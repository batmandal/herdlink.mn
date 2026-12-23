/* HerdLink UI (original prototype code) + platform bridge. Loaded after src/boot.ts. */
(window.HL_BOOT_P||Promise.resolve(null)).then(function(HL_BOOT){
"use strict";
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isNarrow = () => innerWidth <= 720;

/* ---------- module data ---------- */
const MODULES = [
  {id:'drone', name:'Дрон', grid:[0,0], status:'off', metric:'Идэвхжүүлээгүй'},
  {id:'camera', name:'Камер', grid:[1,0], status:'ok', metric:'3/3 бичиж байна'},
  {id:'water', name:'Усны сав', grid:[2,0], status:'warn', metric:'34%'},
  {id:'fence', name:'Цахилгаан хашаа', grid:[0,1], status:'alarm', metric:'3-р хэсэг тасарсан'},
  {id:'registry', name:'Малын бүртгэл', grid:[1,1], status:'ok', metric:'1 284 толгой'},
  {id:'env', name:'Хашааны орчин', grid:[2,1], status:'ok', metric:'−2°C'},
  {id:'gate', name:'Хаалга', grid:[0,2], status:'ok', metric:'Хаалттай'},
  {id:'gps', name:'Малын байршил', grid:[1,2], status:'ok', metric:'312/312 хашаанд'},
  {id:'feed', name:'Тэжээлийн нөөц', grid:[2,2], status:'ok', metric:'Өвс 18 хоног'}
];
const STATUS_TEXT = {ok:'Хэвийн', warn:'Анхааруулга', alarm:'Аюул', off:'Идэвхжүүлээгүй'};
const STATUS_DOT = {ok:'var(--ok)', warn:'var(--warn)', alarm:'var(--alarm)', off:'var(--off)'};

/* ---------- live state: everything below reads from here ---------- */
const ST = {waterLevel:0.72, waterTemp:4.2, hayTotalDays:40, fenceFault:false, wolf:false, hayDays:18, since:{}, ack:{}};
MODULES.forEach(m=>{ m.base=m.status; m.baseMetric=m.metric; });
/* demo starts with only the base module (registry) active; every other module is unlocked from the 3D land, the rail or the Самбар */
const START_ON=HL_BOOT?['registry',...HL_BOOT.ov.modules.filter(m=>m!=='registry')]:['registry','water','fence','camera','feed','gps'];
ST.on={}; START_ON.forEach(id=>ST.on[id]=true);
const isMod=id=>MODULES.some(m=>m.id===id), isOn=id=>!!ST.on[id];
MODULES.forEach(m=>{ if(!isOn(m.id)){ m.status='off'; m.metric='Идэвхжүүлээгүй'; } });
function hhmm(d){ return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); }
/* thresholds are user settings; numbers are turned into plain words before they reach the screen */
const TH={wWarn:35,wAlarm:12,hWarn:8,hAlarm:4,fMin:4,tMin:-15};
/* platform: live values from the farm's gateway (FarmHub) */
function hlApplyState(s,seen){ s=s||{};
  ST.has={water:!!s.water_level, fence:!!s.fence_kv, feed:!!s.hay_days};
  if(s.water_level) ST.waterLevel=Math.max(0,Math.min(1,s.water_level.value/100));
  if(s.fence_kv){ ST.fenceKv=s.fence_kv.value; ST.fenceFault=s.fence_kv.value<TH.fMin; }
  if(s.hay_days) ST.hayDays=Math.max(0,Math.round(s.hay_days.value));
  const off=!seen||Date.now()-seen>15*60000; ST.offline=off; ST.offSince=off?(seen||Date.now()):0; ST.neverSeen=!seen; }
if(HL_BOOT){ const t=HL_BOOT.th;
  TH.wWarn=t.water_level.warn; TH.wAlarm=t.water_level.alarm; TH.hWarn=t.hay_days.warn; TH.hAlarm=t.hay_days.alarm; TH.fMin=t.fence_kv.alarm;
  hlApplyState(HL_BOOT.ov.state,HL_BOOT.ov.gatewaySeen); ST.herd=HL_BOOT.ov.animals; }
let ROLE='owner';
const USE_PER_H=4.1/24;
const waterHours=()=>ST.waterLevel*20/USE_PER_H;
function fmtDur(h){ if(h<1) return '1 цагаас бага'; if(h<36) return `≈ ${Math.round(h)} цаг`; return `≈ ${Math.round(h/24)} хоног`; }
function untilTx(h){ const now=new Date(), d=new Date(now.getTime()+h*3600e3); const tm=new Date(now.getTime()+864e5);
  const day=d.toDateString()===now.toDateString()?'өнөөдөр':d.toDateString()===tm.toDateString()?'маргааш':`${d.getMonth()+1}-р сарын ${d.getDate()}`; return `${day} ${hhmm(d)}`; }
const FENCE_PLACE='Урд хашаа, худгийн ард';
function stormHours(){ const d=new Date(), t=new Date(d); t.setDate(d.getDate()+1); t.setHours(14,0,0,0); return Math.max(0,Math.round((t-d)/3600e3)); }
const offAgo=()=>ST.offSince?Math.max(1,Math.round((Date.now()-ST.offSince)/60000)):0;
function evalModule(id){
  if(!isOn(id)) return {s:'off',m:'Идэвхжүүлээгүй'};
  switch(id){
    case 'water': { const pct=Math.round(ST.waterLevel*100), m3=(ST.waterLevel*20).toFixed(1);
      if(pct<TH.wAlarm) return {s:'alarm',m:'Ус дуусч байна',pct,m3};
      if(pct<TH.wWarn) return {s:'warn',m:`${fmtDur(waterHours())} хүрнэ`,pct,m3};
      return {s:'ok',m:pct+'%',pct,m3}; }
    case 'fence': return ST.fenceFault?{s:'alarm',m:ST.fenceKv!=null?`Хүчдэл ${ST.fenceKv.toFixed(1)} кВ`:'Урд хашаа тасарсан'}:{s:'ok',m:`${ST.fenceKv!=null?ST.fenceKv.toFixed(1):'8.2'} кВ`};
    case 'camera': return ST.wolf?{s:'alarm',m:'Чоно илэрлээ'}:{s:'ok',m:(MODULES.find(x=>x.id==='camera').baseMetric)||'3/3 бичиж байна'};
    case 'drone': return {s:'ok',m:'Бааз дээр, 96%'};
    case 'feed': { const d=ST.hayDays, m=`Өвс ${d} хоног`; return d<TH.hAlarm?{s:'alarm',m}:d<TH.hWarn?{s:'warn',m}:{s:'ok',m}; }
  }
  const m=MODULES.find(x=>x.id===id); return {s:m.base,m:m.baseMetric};
}
const ALERT_TEXT = {
  water:{alarm:['Усны сав хоосорлоо','Түвшин {pct}%, малд ≈ 4 цагийн ус үлдлээ'], warn:['Усны түвшин буурч байна','Түвшин {pct}%']},
  fence:{alarm:['Цахилгаан хашаа тасарлаа','3-р хэсэг, хүчдэл 0 кВ']},
  camera:{alarm:['Камерт чоно илэрлээ','Камер 2, өвөлжөөний баруун тал']},
  feed:{alarm:['Өвсний нөөц дуусах дөхлөө','{d} хоногийн нөөц үлдлээ'], warn:['Өвсний нөөц багасаж байна','{d} хоногийн нөөц үлдлээ']}
};
let newAlarms=[];
function evalAll(){ newAlarms=[];
  MODULES.forEach(m=>{ const r=evalModule(m.id), prev=m.status; m.status=r.s; m.metric=(m.id==='gate'&&m.liveMetric)||r.m; m.info=r;
    if((r.s==='alarm'||r.s==='warn') && r.s!==prev){ ST.since[m.id]=new Date(); ST.ack[m.id]=false; if(r.s==='alarm') newAlarms.push(m.id); }
    if(r.s==='ok'||r.s==='off'){ delete ST.since[m.id]; delete ST.ack[m.id]; } }); }
function alertFor(m){ if(m.status!=='alarm'&&m.status!=='warn') return null; const h=waterHours(); let t=null;
  if(m.id==='water') t=m.status==='alarm'?['Усны сав хоосорч байна',`Малд ${fmtDur(h)} хүрэх ус үлдлээ, ${untilTx(h)} гэхэд дуусна`]:['Ус удахгүй дуусна',`${untilTx(h)} гэхэд дуусна, одоо ${m.info.pct}%`];
  if(m.id==='fence') t=['Цахилгаан хашаа тасарлаа',`${FENCE_PLACE}, тэр хэсэгт гүйдэл алга`];
  if(m.id==='camera') t=['Камерт чоно илэрлээ','Камер 2, өвөлжөөний баруун тал, хоньдоос ≈ 120 м'];
  if(m.id==='feed') t=m.status==='alarm'?['Өвс дуусах дөхлөө',`${ST.hayDays} хоногийн өвс үлдлээ, шуурганаас өмнө захиална уу`]:['Өвсний нөөц багасаж байна',`${ST.hayDays} хоногийн өвс үлдлээ`];
  if(!t) return null; return {title:t[0], sub:t[1], time:hhmm(ST.since[m.id]||new Date())}; }
function activeAlerts(){ return MODULES.filter(m=>m.status==='alarm'||m.status==='warn').sort((a,b)=>(a.status==='alarm'?0:1)-(b.status==='alarm'?0:1)).map(m=>({m,a:alertFor(m)})).filter(x=>x.a); }
const AI_HINT={water:'Ус ≈ 4 цагт дуусна. Шуурга эхлэхээс өмнө дүүргэх хэрэгтэй, насосыг алсаас асааж болно.',
  fence:'Урд хашаа худгийн ард тасарсан. Тэр хэсэгт хамгийн ойр 46 хонь бэлчиж байна, сүргийг өвөлжөө рүү ойртуулах нь зөв.',
  camera:'Чоно хоньдоос ≈ 120 м зайд байна. Хашааны гэрэл, дуут дохиог асаахыг санал болгож байна.',
  feed:'Өвс цөөн хоногт дуусна. Шуурганаас болж тээвэр саатаж болзошгүй тул өнөөдөр захиалах нь зөв.'};
evalAll();

function spark(values, cls){
  const w=300,h=64,min=Math.min(...values),max=Math.max(...values);
  const pts=values.map((v,i)=>[i*(w/(values.length-1)), h-6-((v-min)/(max-min||1))*(h-14)]);
  const d=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' ');
  const col = cls==='warn'?'var(--warn)':'var(--forest)';
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${d} L${w} ${h} L0 ${h}Z" fill="${col}" opacity=".12"/><path d="${d}" fill="none" stroke="${col}" stroke-width="2.4" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}
function rows(list){return '<dl class="rows">'+list.map(r=>`<div class="row"><dt>${r[0]}</dt><dd class="${r[2]||''}">${r[1]}</dd></div>`).join('')+'</dl>';}

const DETAIL = {
  water:()=>{ const r=evalModule('water'), days=(ST.waterLevel*20/4.1).toFixed(1), cls=r.s==='ok'?'':r.s;
    const wh=waterHours(); const lead = r.s==='alarm'?`Савны ус бараг дууссан. Малд ${fmtDur(wh)} хүрэх ус үлдсэн тул яаралтай дүүргэнэ үү.`:r.s==='warn'?`Одоогийн хэрэглээгээр ${untilTx(wh)} гэхэд дуусна.`:`Хангалттай. ${fmtDur(wh)} хүрнэ.`;
    const series=Array.from({length:24},(_,i)=>r.pct+(23-i)*1.1);
    return {lead, body: rows([['Түвшин',`${r.pct}% (${r.m3} / 20 м³)`,cls],['Өнөөдөр хэрэглэсэн','4.1 м³'],['Хүрэх хугацаа',`${fmtDur(wh)}, ${untilTx(wh)} хүртэл`,cls],['Насос','Унтраалттай']])+
      `<div class="spark"><small>Сүүлийн 24 цаг</small>${spark(series,cls?'warn':'')}</div>`, action:'Усны савны хуудас нээх'}; },
  fence:()=> ST.fenceFault ? ({lead:'Урд хашааны утас худгийн ард тасарсан. Тэндээс цааш гүйдэл очихгүй байна.',
      body: rows([['Энергизатор','8.2 кВ'],['Тасарсан газар','Урд хашаа, худгийн ард','alarm'],['Гэмтэл гарсан',`Өнөөдөр ${hhmm(ST.since.fence||new Date())}`,'alarm'],['Нийт урт','1.8 км, 9 шон']]), action:'Цахилгаан хашааны хуудас нээх'})
    : ({lead:'Бүх хэсэгт хүчдэл хэвийн.', body: rows([['Энергизатор','8.2 кВ'],['Хамгийн сул цэг','6.9 кВ, 5-р хэсэг'],['Сүүлийн гэмтэл','10-р сарын 12'],['Нийт урт','1.8 км, 9 шон']]), action:'Цахилгаан хашааны хуудас нээх'}),
  gate:()=>({lead:'Хаалгыг алсаас нээж хаана. Удаан онгорхой байвал мэдэгдэнэ.',
    body: rows([['Одоо',gateState.open?'Нээлттэй':'Хаалттай'],['Хаалга','3, бүгд мотортой'],['Сүүлд','Тугалын хашааны хаалга нээгдсэн, 14:30'],['Мэдэгдэх','30 минутаас удаан онгорхой бол']]),
    action:'Хаалганы хуудас нээх'}),
  camera:()=> ST.wolf ? ({lead:'Камер 2 өвөлжөөний баруун талд чоно илрүүллээ. Илрэх үеийн бичлэгийг тусад нь хадгалсан.',
      body: rows([['Илэрсэн','Чоно, 1','alarm'],['Байршил','Камер 2, баруун тал'],['Хоньдоос зай','≈ 120 м','alarm'],['Илэрсэн цаг',hhmm(ST.since.camera||new Date())]]), action:'Шууд дүрс үзэх'})
    : ({lead:'Бүх камер онлайн, тасралтгүй бичиж байна.',
      body: rows([['Камер','3, бүгд онлайн'],['Бичлэг хадгалах','7 хоног'],['Чоно, хүн илрүүлэлт','24 цагт илрээгүй'],['Төллөх шинжтэй','Хонь 1, хашаанд']]), action:'Камерын хуудас нээх'}),
  registry:()=>({lead:'Эзэмшиж буй төрлүүд л харагдана. RFID, QR, зүс, удмаар хайна. Хашааны RFID уншигчаар тоолно.',
    body: rows([['Нийт','1 284 толгой'],['Сүүлийн тооллого','07:36, 1 284 / 1 284'],['Хонь','812'],['Ямаа','356'],['Үхэр','74'],['Адуу','42'],['Сүүлд бүртгэсэн','10-р сарын 18']]),
    action:'Малын бүртгэл нээх'}),
  env:()=>({lead:'Хашаан доторх орчин хэвийн. Маргаашийн шуурганаас өмнө саравчны хаалтыг шалгаарай.',
    body: rows([['Хашаан дотор','−2°C'],['Гадна','−6°C'],['Чийгшил','68%'],['Салхи','6 м/с']])+
    `<div class="spark"><small>Хашаан доторх хэм, 24 цаг</small>${spark([-1,-1.5,-2,-3,-4,-4.5,-5,-4.8,-4,-3,-1.5,0,1,2,2.5,2,1.5,0.5,0,-0.5,-1,-1.5,-2,-2])}</div>`,
    action:'Орчны хуудас нээх'}),
  gps:()=>({lead:'Хүзүүвчтэй бүх мал хашааны хүрээнд байна.',
    body: rows([['Хүзүүвчтэй','312 толгой'],['Хашааны хүрээнд','312'],['Хамгийн хол','Өвөлжөөнөөс 1.9 км'],['Сүүлд шинэчилсэн','2 минутын өмнө']]),
    action:'Малын байршил нээх'}),
  feed:()=>{ const r=evalModule('feed'), cls=r.s==='ok'?'':r.s, tn=(ST.hayDays*0.76).toFixed(1);
    return {lead: r.s==='ok'?'Өвс, тэжээлийн нөөц хэвийн.':`Өвсний нөөц ${ST.hayDays} хоногт дуусна. Маргаашийн шуурганаас өмнө нөөцөө нэмэх хэрэгтэй.`,
      body: rows([['Өвсний нөөц',`${tn} т, ≈ ${ST.hayDays} хоног`,cls],['Тэжээл','640 кг'],['Өнөөдөр жинлэсэн','38 толгой'],['Дундаж жин','48.6 кг']])+
      `<div class="spark"><small>Хонины дундаж жин, 12 долоо хоног</small>${spark([41.2,42,42.6,43.5,44.1,45,45.4,46.3,47,47.5,48.1,48.6])}</div>`,
      action:'Тэжээлийн нөөц нээх'}; },
  drone:()=>({lead:'Энэ модулийг идэвхжүүлээгүй байна. Дроноор бэлчээр, сүргийг агаараас шалгаж, төөрсөн малыг хайна.',
    body: rows([['Төлөв','Идэвхжүүлээгүй'],['Шаардлагатай','Дрон, буух талбай']]),
    action:'Идэвхжүүлэх'}),
  ai:()=>{ const list=activeAlerts();
    const notes = list.length ? list.map(({m,a,iss})=>`<div class="note"><b>${m.name}</b>${iss&&!iss.legacy?(iss.hint||a.sub):(AI_HINT[m.id]||'')}</div>`).join('')
      : `<div class="note"><b>Өнөөдөр</b>Анхаарах зүйл алга. Ус ${Math.round(ST.waterLevel*100)}%, өвс ${ST.hayDays} хоногийн нөөцтэй. Маргаашийн шуурганаас өмнө малаа үдээс өмнө хашаалаарай.</div>`;
    return {lead:'Модулиудын мэдээллийг хооронд нь холбож дүгнэнэ.', body: notes+`<div class="chips"><button>Өвс хэд хоног хүрэх вэ?</button><button>Энэ сард хэдэн мал жин нэмсэн бэ?</button></div>
      <div class="ask"><input type="text" placeholder="Асуулт бичих" aria-label="Туслахаас асуух"></div>`, action:'Туслах нээх', title:'Туслах', status:'ok'}; },
  weather:()=>({lead:'Маргааш 14:00-с цасан шуурга, салхи 18 м/с хүрнэ. Малаа үдээс өмнө хашаалаарай.',
    body: rows([['Одоо','−6°C, үүлэрхэг'],['Салхи','6 м/с, баруун хойноос'],['Шөнө','−14°C']])+
    `<div class="fc"><div>Маргааш<strong>−9°</strong></div><div class="w">Шуурга<strong>18 м/с</strong></div><div>Пүрэв<strong>−12°</strong></div></div>`,
    action:'Цаг агаарын хуудас нээх', title:'Цаг агаар', status:'warn'})
};

/* ---------- three.js setup ---------- */
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({antialias:true, alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-10,10,10,-10,0.1,200);
const CAM_DIR = new THREE.Vector3(1,1,1).normalize();
const camTarget = new THREE.Vector3(0,-0.6,0), camTargetGoal = camTarget.clone();
let zoom = 1, zoomGoal = 1, viewShift = 0, viewShiftGoal = 0, cx = innerWidth/2, cy = innerHeight*0.52;

const hemi = new THREE.HemisphereLight(0xffffff, 0x9c8a6a, 0.62);
scene.add(hemi);
const sunLight = new THREE.DirectionalLight(0xfff3e0, 1.05);
sunLight.position.set(9,16,2);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048,2048);
const sc = sunLight.shadow.camera; sc.left=-11; sc.right=11; sc.top=11; sc.bottom=-11; sc.near=1; sc.far=50;
sunLight.shadow.bias = -0.0006; sunLight.shadow.normalBias = 0.02; sunLight.shadow.radius = 1.5;
scene.add(sunLight);
const fill = new THREE.DirectionalLight(0xdfeeff, 0.22); fill.position.set(-6,6,12); scene.add(fill);

const world = new THREE.Group(); scene.add(world);

/* ---------- helpers ---------- */
const C = h => new THREE.Color(h).convertSRGBToLinear();
function mat(hex, o={}){ return new THREE.MeshStandardMaterial(Object.assign({color:C(hex), roughness:0.78, metalness:0}, o)); }
function M(geo, m, x=0,y=0,z=0, parent){ const o=new THREE.Mesh(geo,m); o.position.set(x,y,z); o.castShadow=true; o.receiveShadow=true; if(parent) parent.add(o); return o; }
function rod(a,b,r,m,parent,seg=6){ const d=new THREE.Vector3().subVectors(b,a); const len=d.length();
  const o=new THREE.Mesh(new THREE.CylinderGeometry(r,r,len,seg), m); o.position.copy(a).addScaledVector(d,0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), d.clone().normalize()); o.castShadow=true; parent.add(o); return o; }
function rrShape(w,h,r){ const s=new THREE.Shape(), x=-w/2, y=-h/2;
  s.moveTo(x+r,y); s.lineTo(x+w-r,y); s.absarc(x+w-r,y+r,r,-Math.PI/2,0); s.lineTo(x+w,y+h-r); s.absarc(x+w-r,y+h-r,r,0,Math.PI/2);
  s.lineTo(x+r,y+h); s.absarc(x+r,y+h-r,r,Math.PI/2,Math.PI); s.lineTo(x,y+r); s.absarc(x+r,y+r,r,Math.PI,Math.PI*1.5); return s; }
function slab(w,d,h,r,bevel){ const g=new THREE.ExtrudeGeometry(rrShape(w,d,r),{depth:h,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:5,curveSegments:10});
  g.rotateX(-Math.PI/2); return g; }
function rng(seed){ return function(){ seed|=0; seed=seed+0x6D2B79F5|0; let t=Math.imul(seed^seed>>>15,1|seed); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
function canvasTex(w,h,draw){ const c=document.createElement('canvas'); c.width=w; c.height=h; draw(c.getContext('2d'),w,h);
  const t=new THREE.CanvasTexture(c); t.encoding=THREE.sRGBEncoding; t.anisotropy=4; return t; }

/* palette: Говийн шороо — forest green, terracotta, ochre */
const MAT = {
  grass: mat('#86C043',{roughness:0.92}), grassOff: mat('#B7BFA9',{roughness:0.95}),
  soil: mat('#B06844',{roughness:0.95}), soilOff: mat('#A99686',{roughness:0.95}),
  bush: mat('#5C9A3C'), bush2: mat('#74AE45'), rock: mat('#A9A69C',{flatShading:true}),
  flower: mat('#FFFFFF'), wool: mat('#F4EFE3',{roughness:1}), head: mat('#3B312B'), leg: mat('#4B3F37'),
  wood: mat('#A0693F'), woodDark: mat('#7A4D2E'), metal: mat('#C5CCCF',{metalness:0.35,roughness:0.42}),
  dark: mat('#3E4549',{roughness:0.5}), white: mat('#EEF0EC',{roughness:0.55}), felt: mat('#F5F0E6',{roughness:0.95}),
  roof: mat('#E7DFCF',{roughness:0.95}), ochre: mat('#D9A23A',{roughness:0.6}), terra: mat('#C2593A',{roughness:0.7}),
  hay: mat('#DDB45A',{roughness:1}), feed: mat('#C98E3E',{roughness:1}), concrete: mat('#CFC9BC',{roughness:0.9}),
  water: new THREE.MeshStandardMaterial({color:C('#3C97CF'),roughness:0.12,metalness:0.05,transparent:true,opacity:0.88}),
  waterTop: new THREE.MeshStandardMaterial({color:C('#6CB8E3'),roughness:0.08,metalness:0.1,transparent:true,opacity:0.95}),
  glass: new THREE.MeshStandardMaterial({color:C('#DCEAF0'),roughness:0.12,metalness:0.1,transparent:true,opacity:0.32,side:THREE.DoubleSide,depthWrite:false}),
  cone: new THREE.MeshBasicMaterial({color:C('#B9E08F'),transparent:true,opacity:0.18,depthWrite:false,side:THREE.DoubleSide}),
  alarm: new THREE.MeshStandardMaterial({color:C('#D8342A'),emissive:C('#D8342A'),emissiveIntensity:0.9,roughness:0.5}),
  warnGlow: new THREE.MeshBasicMaterial({color:C('#F0B23A'),transparent:true,opacity:0.7,depthWrite:false}),
  led: new THREE.MeshStandardMaterial({color:C('#4CC46A'),emissive:C('#4CC46A'),emissiveIntensity:1.2}),
  rec: new THREE.MeshStandardMaterial({color:C('#E0463A'),emissive:C('#E0463A'),emissiveIntensity:1.4}),
  spark: new THREE.MeshBasicMaterial({color:C('#FFE38A')}),
  doorGlow: new THREE.MeshStandardMaterial({color:C('#C2593A'),emissive:C('#FFB35C'),emissiveIntensity:0,roughness:0.7}),
  wire: mat('#D9DDDF',{metalness:0.5,roughness:0.35})
};
const solarTex = canvasTex(256,160,(g,w,h)=>{ g.fillStyle='#2D4A86'; g.fillRect(0,0,w,h); g.strokeStyle='#A9BFE6'; g.lineWidth=3;
  for(let i=0;i<=6;i++){ g.beginPath(); g.moveTo(i*w/6,0); g.lineTo(i*w/6,h); g.stroke(); }
  for(let j=0;j<=4;j++){ g.beginPath(); g.moveTo(0,j*h/4); g.lineTo(w,j*h/4); g.stroke(); } });
MAT.solar = new THREE.MeshStandardMaterial({map:solarTex, roughness:0.25, metalness:0.3});
const scaleTex = canvasTex(256,128,(g,w,h)=>{ g.fillStyle='#16201A'; g.fillRect(0,0,w,h); g.fillStyle='#7EE08F'; g.font='bold 68px system-ui,sans-serif'; g.textAlign='center'; g.textBaseline='middle'; g.fillText('48.6',w/2,h/2+4); });
MAT.scaleScreen = new THREE.MeshStandardMaterial({map:scaleTex, emissive:C('#ffffff'), emissiveMap:scaleTex, emissiveIntensity:0.6});

const G = {
  sphere: new THREE.SphereGeometry(1,18,14), sphereLo: new THREE.SphereGeometry(1,10,8),
  leg: new THREE.CylinderGeometry(0.03,0.026,0.2,6), collar: new THREE.TorusGeometry(0.1,0.022,6,16),
  rock: new THREE.DodecahedronGeometry(0.12), post: new THREE.CylinderGeometry(0.045,0.05,0.62,8)
};

/* ---------- reusable props ---------- */
function sheep(parent,x,z,rot=0,opt={}){
  if(!opt.force){ const e=new THREE.Group(); e.position.set(x,0,z); parent.add(e); return e; }
  const s=new THREE.Group();
  const b=M(G.sphere,MAT.wool,0,0.29,0,s); b.scale.set(0.3,0.19,0.2);
  const b2=M(G.sphere,MAT.wool,0.09,0.34,0,s); b2.scale.set(0.17,0.14,0.17);
  const b3=M(G.sphere,MAT.wool,-0.1,0.33,0,s); b3.scale.set(0.18,0.14,0.17);
  const tail=M(G.sphere,MAT.wool,-0.28,0.24,0,s); tail.scale.set(0.09,0.1,0.12);
  const hy = opt.down?0.19:0.36, hx = opt.down?0.36:0.33;
  const head=M(G.sphere,MAT.head,hx,hy,0,s); head.scale.set(0.11,0.085,0.075);
  [-1,1].forEach(k=>{ const e=M(G.sphereLo,MAT.head,hx-0.04,hy+0.02,k*0.08,s); e.scale.set(0.05,0.018,0.045); });
  [[0.15,0.09],[0.15,-0.09],[-0.15,0.09],[-0.15,-0.09]].forEach(p=>M(G.leg,MAT.leg,p[0],0.1,p[1],s));
  if(opt.collar){ const c=M(G.collar,MAT.ochre,0.24,0.31,0,s); c.rotation.y=Math.PI/2; c.rotation.x=0.25; }
  s.position.set(x,0,z); s.rotation.y=rot; parent.add(s); return s;
}
const WOLF_F=mat('#8A8276'), WOLF_D=mat('#4E4840');
function wolf(parent,x,z,rot=0){ const w=new THREE.Group();
  const b=M(G.sphere,WOLF_F,0,0.36,0,w); b.scale.set(0.34,0.15,0.13);
  const ch=M(G.sphere,WOLF_F,0.2,0.41,0,w); ch.scale.set(0.15,0.16,0.13);
  const hd=M(G.sphere,WOLF_F,0.38,0.52,0,w); hd.scale.set(0.11,0.1,0.09);
  const sn=M(G.sphere,WOLF_D,0.5,0.49,0,w); sn.scale.set(0.09,0.045,0.05);
  [-1,1].forEach(k=>M(new THREE.ConeGeometry(0.035,0.1,8),WOLF_F,0.35,0.64,k*0.05,w));
  [[0.2,0.08],[0.2,-0.08],[-0.22,0.08],[-0.22,-0.08]].forEach(p=>M(new THREE.CylinderGeometry(0.026,0.02,0.3,6),WOLF_D,p[0],0.15,p[1],w));
  const tl=M(new THREE.CylinderGeometry(0.035,0.015,0.32,6),WOLF_F,-0.42,0.3,0,w); tl.rotation.z=-1.0;
  w.position.set(x,0,z); w.rotation.y=rot; parent.add(w); return w; }
const GLOW_RED=C('#E0463A'), GLOW_AMBER=C('#F0B23A'), CONE_RED=C('#E0463A'), CONE_GREEN=C('#B9E08F');
function bush(parent,x,z,s=1){ return rock(parent,x,z,s*0.8); }
function bushOld(parent,x,z,s=1){ const g=new THREE.Group(); g.position.set(x,0,z); g.scale.setScalar(s);
  const a=M(G.sphere,MAT.bush,0,0.2,0,g); a.scale.set(0.26,0.24,0.26);
  const b=M(G.sphere,MAT.bush2,0.2,0.15,0.08,g); b.scale.set(0.19,0.17,0.19);
  const c=M(G.sphere,MAT.bush2,-0.12,0.12,0.18,g); c.scale.set(0.15,0.13,0.15);
  parent.add(g); return g; }
function rock(parent,x,z,s=1){ const r=M(G.rock,MAT.rock,x,0.05*s,z,parent); r.scale.set(s*1.2,s*0.7,s); r.rotation.y=x*3; return r; }
function flowers(){}
function flowersOld(parent,seed,n,avoid){ const R=rng(seed); for(let i=0;i<n;i++){ const x=(R()-0.5)*3, z=(R()-0.5)*3;
  if(avoid && avoid(x,z)) continue; const f=M(G.sphereLo,MAT.flower,x,0.03,z,parent); f.scale.setScalar(0.035); f.castShadow=false; } }
function solarPanel(parent,x,z,rot,w=0.9,h=0.6){ const g=new THREE.Group(); g.position.set(x,0,z); g.rotation.y=rot;
  M(new THREE.BoxGeometry(0.05,0.35,0.05),MAT.metal,0,0.17,0,g);
  const p=M(new THREE.BoxGeometry(w,0.035,h),MAT.solar,0,0.4,0,g); p.rotation.x=-0.55;
  const back=M(new THREE.BoxGeometry(w+0.03,0.02,h+0.03),MAT.metal,0,0.385,0.01,g); back.rotation.x=-0.55;
  parent.add(g); return g; }

/* ---------- tiles ---------- */
function noiseDots(g,w,h,n,cols,rmax){ for(let i=0;i<n;i++){ g.fillStyle=cols[(Math.random()*cols.length)|0]; const r=Math.random()*rmax+0.5; g.fillRect(Math.random()*w,Math.random()*h,r,r); } }
function soilTexture(pal){ return canvasTex(1024,272,(g,w,h)=>{
  const bands=[[0,0.13,pal[0]],[0.13,0.42,pal[1]],[0.42,0.74,pal[2]],[0.74,1.01,pal[3]]];
  bands.forEach(([a,b,col],bi)=>{ g.fillStyle=col; g.beginPath(); g.moveTo(0,a*h);
    for(let x=0;x<=w;x+=16) g.lineTo(x,a*h+(bi?Math.sin(x*0.013+bi*2)*5+Math.random()*4:0));
    g.lineTo(w,b*h+8); g.lineTo(0,b*h+8); g.closePath(); g.fill(); });
  noiseDots(g,w,h,9000,['rgba(255,255,255,.07)','rgba(0,0,0,.09)','rgba(60,30,10,.12)'],2.2);
  for(let i=0;i<140;i++){ const x=Math.random()*w, y=h*(0.3+Math.random()*0.68), rx=3+Math.random()*9, ry=rx*(0.55+Math.random()*0.3);
    g.fillStyle=pal[4]; g.beginPath(); g.ellipse(x,y,rx,ry,Math.random()*3,0,Math.PI*2); g.fill();
    g.fillStyle='rgba(255,255,255,.22)'; g.beginPath(); g.ellipse(x-rx*0.3,y-ry*0.35,rx*0.45,ry*0.35,0,0,Math.PI*2); g.fill(); }
  g.strokeStyle='rgba(40,25,15,.55)'; g.lineWidth=1.4;
  for(let i=0;i<50;i++){ let x=Math.random()*w, y=4; g.beginPath(); g.moveTo(x,y); for(let k=0;k<6;k++){ x+=(Math.random()-0.5)*14; y+=6+Math.random()*7; g.lineTo(x,y); } g.stroke(); }
  const gr=g.createLinearGradient(0,0,0,h); gr.addColorStop(0,'rgba(0,0,0,0)'); gr.addColorStop(1,'rgba(0,0,0,.28)'); g.fillStyle=gr; g.fillRect(0,0,w,h); }); }
function grassTop(base,light,dark){ return canvasTex(512,512,(g,w,h)=>{ g.fillStyle=base; g.fillRect(0,0,w,h);
  for(let i=0;i<70;i++){ const x=Math.random()*w,y=Math.random()*h,r=20+Math.random()*60; const gr=g.createRadialGradient(x,y,0,x,y,r); gr.addColorStop(0,Math.random()<.5?light:dark); gr.addColorStop(1,'rgba(0,0,0,0)'); g.globalAlpha=0.35; g.fillStyle=gr; g.fillRect(x-r,y-r,r*2,r*2); }
  g.globalAlpha=1; noiseDots(g,w,h,14000,[light,dark,'rgba(255,255,255,.15)'],1.8); }); }
function grassSide(top,bottom){ return canvasTex(1024,80,(g,w,h)=>{ const gr=g.createLinearGradient(0,0,0,h); gr.addColorStop(0,top); gr.addColorStop(1,bottom); g.fillStyle=gr; g.fillRect(0,0,w,h);
  noiseDots(g,w,h,3000,['rgba(0,0,0,.08)','rgba(255,255,255,.08)'],1.6);
  g.fillStyle=bottom; for(let x=0;x<w;x+=5){ const bh=6+Math.random()*12; g.beginPath(); g.moveTo(x,h); g.lineTo(x+2.5,h-bh); g.lineTo(x+5,h); g.fill(); } }); }
const TEX={ soil:soilTexture(['#4A3020','#7A4C30','#9C6642','#7C5036','#B9A48A']), soilOff:soilTexture(['#5E5650','#857A70','#9C9186','#80766D','#C2BBB2']),
  grassTop:grassTop('#86C043','#9ED35C','#6CA634'), grassTopOff:grassTop('#B7BFA9','#C8CFBC','#A2AA95'),
  grassSide:grassSide('#7DB83E','#5E8F2C'), grassSideOff:grassSide('#AEB6A0','#8F977F') };
const ground=(map,rough=0.95)=>new THREE.MeshStandardMaterial({map,roughness:rough});
const GRASS_M=[ground(TEX.grassSide),ground(TEX.grassSide),ground(TEX.grassTop),ground(TEX.grassSide),ground(TEX.grassSide),ground(TEX.grassSide)];
const GRASS_OFF_M=[ground(TEX.grassSideOff),ground(TEX.grassSideOff),ground(TEX.grassTopOff),ground(TEX.grassSideOff),ground(TEX.grassSideOff),ground(TEX.grassSideOff)];
const SOIL_M=ground(TEX.soil), SOIL_OFF_M=ground(TEX.soilOff);
/* status visuals that read without text */
const STRIP_COL={ok:C('#86D98C'),warn:C('#F4B43A'),alarm:C('#FF4A3D'),off:C('#A8ADA6')};
function iconTex(kind){ return canvasTex(128,128,(g,w,h)=>{ g.lineJoin='round';
  if(kind==='alarm'){ g.fillStyle='#D8342A'; g.beginPath(); for(let i=0;i<8;i++){ const a=Math.PI/8+i*Math.PI/4; g.lineTo(w/2+Math.cos(a)*56,h/2+Math.sin(a)*56); } g.closePath(); g.fill(); g.strokeStyle='#fff'; g.lineWidth=6; g.stroke(); }
  else { g.fillStyle='#F2B23A'; g.beginPath(); g.moveTo(w/2,10); g.lineTo(w-8,h-16); g.lineTo(8,h-16); g.closePath(); g.fill(); g.strokeStyle='#fff'; g.lineWidth=6; g.stroke(); }
  g.fillStyle=kind==='alarm'?'#fff':'#3A2A06'; g.fillRect(w/2-7,kind==='alarm'?30:42,14,kind==='alarm'?44:40); g.beginPath(); g.arc(w/2,kind==='alarm'?92:100,8,0,Math.PI*2); g.fill(); }); }
const ICON_M={alarm:new THREE.SpriteMaterial({map:iconTex('alarm'),depthTest:false}),warn:new THREE.SpriteMaterial({map:iconTex('warn'),depthTest:false})};
const S = 3.6, PITCH = 4.15;
const grassGeo = new THREE.BoxGeometry(S,0.28,S), soilGeo = new THREE.BoxGeometry(S-0.04,0.95,S-0.04);
const haloGeo = new THREE.ShapeGeometry(rrShape(S+0.55,S+0.55,0.06),2); haloGeo.rotateX(-Math.PI/2);
const tiles = {};
const pickables = [];

function makeTile(mod){
  const g = new THREE.Group();
  g.position.set((mod.grid[0]-1)*PITCH, 0, (mod.grid[1]-1)*PITCH);
  g.userData.id = mod.id;
  const off = mod.status==='off';
  const grass = M(grassGeo, off?GRASS_OFF_M:GRASS_M, 0, -0.14, 0, g);
  const soil = M(soilGeo, off?SOIL_OFF_M:SOIL_M, 0, -0.28-0.475, 0, g);
  const stripM=new THREE.MeshBasicMaterial({color:STRIP_COL.ok}); const strip=new THREE.Group(); g.add(strip);
  [[0,S/2+0.012,S+0.03,0.024],[0,-S/2-0.012,S+0.03,0.024],[S/2+0.012,0,0.024,S+0.03],[-S/2-0.012,0,0.024,S+0.03]].forEach(([x,z,w,d])=>{ const m=new THREE.Mesh(new THREE.BoxGeometry(w,0.07,d),stripM); m.position.set(x,-0.3,z); strip.add(m); });
  const icon=new THREE.Sprite(ICON_M.alarm); icon.scale.setScalar(0.85); icon.position.set(0,2.95,0); icon.visible=false; icon.renderOrder=10; g.add(icon);
  grass.castShadow=false; soil.castShadow=false;
  const halo=new THREE.Mesh(haloGeo,new THREE.MeshBasicMaterial({color:GLOW_RED,transparent:true,opacity:0,depthWrite:false})); halo.position.y=-0.14; halo.renderOrder=-1; g.add(halo);
  const content = new THREE.Group(); g.add(content);
  world.add(g);
  const t = {group:g, content, mod, lift:0, liftGoal:0, spin:0, spinGoal:0, hover:false, update:null,
    anchor:new THREE.Vector3(S/2-0.15, -0.25, S/2-0.15)};
  t.halo=halo; t.stripM=stripM; t.icon=icon; tiles[mod.id]=t; pickables.push(g);
  return t;
}

/* focus on a problem: calm the healthy tiles a little (still clearly working), tint + grow the problem tile */
const DIM_C=new THREE.Color(), RED_TINT=new THREE.Color('#E2452F');
let _matUse=null; function MAT_USE(){ if(_matUse) return _matUse; _matUse=new Map(); Object.values(tiles).forEach(t=>{ const seen=new Set(); t.group.traverse(o=>{ if(!o.isMesh||!o.material) return; (Array.isArray(o.material)?o.material:[o.material]).forEach(m=>{ if(m&&!seen.has(m)){ seen.add(m); _matUse.set(m,(_matUse.get(m)||0)+1); } }); }); }); return _matUse; }
function tileMats(t){ if(t.mats) return t.mats; const skip=new Set([t.icon,t.halo]); t.group.children.forEach(c=>{ if(c.children&&c.children.length&&c.children.every(x=>x.material===t.stripM)) c.children.forEach(x=>skip.add(x)); });
  const list=[]; t.group.traverse(o=>{ if(!o.isMesh||skip.has(o)||!o.material) return;
    /* materials only this tile uses are tinted in place (its animations keep their references); shared ones get a private copy */
    const own=m=>{ if(!m||!m.color) return m; if(m.userData.hlOwner===t.mod.id) return m;
      if((MAT_USE().get(m)||0)<=1){ m.userData.hlOwner=t.mod.id; m.userData.base=m.color.clone(); list.push(m); return m; }
      const c=m.clone(); c.userData.hlOwner=t.mod.id; c.userData.base=m.color.clone(); list.push(c); return c; };
    o.material=Array.isArray(o.material)?o.material.map(own):own(o.material); });
  t.group.traverse(o=>{ if(!o.isMesh||skip.has(o)) return; (Array.isArray(o.material)?o.material:[o.material]).forEach(m=>{ if(m&&m.userData.hlOwner===t.mod.id&&!list.includes(m)) list.push(m); }); });
  t.mats=list; t.dimNow=-1; return list; }
function paintTile(t,dim,red){ const key=dim.toFixed(3)+'|'+red.toFixed(3); if(t.paintKey===key) return; t.paintKey=key;
  tileMats(t).forEach(m=>{ const b=m.userData.base; if(!b) return; m.color.copy(b);
    if(dim>0){ if(m.map){ /* textured ground: pull the green down so it reads grey-olive */ DIM_C.setRGB(1-0.08*dim,1-0.4*dim,1-0.14*dim); m.color.multiply(DIM_C).multiplyScalar(1-0.14*dim); }
      else { const l=b.r*0.3+b.g*0.59+b.b*0.11; DIM_C.setRGB(l,l,l); m.color.lerp(DIM_C,0.8*dim).multiplyScalar(1-0.32*dim); } }
    if(red>0) m.color.lerp(RED_TINT,red); }); }

/* 1. Усны сав */
function buildWater(t){
  const c=t.content, tank=new THREE.Group(); tank.position.set(-0.45,0,-0.35); c.add(tank);
  M(new THREE.CylinderGeometry(0.92,0.98,0.1,40),MAT.concrete,0,0.05,0,tank);
  const H=1.45, R=0.7, base=0.1;
  [0,1,2,3].forEach(i=>{ const a=i*Math.PI/2+Math.PI/4; M(new THREE.BoxGeometry(0.07,0.18,0.07),MAT.metal,Math.cos(a)*0.55,base+0.09,Math.sin(a)*0.55,tank); });
  const shellY = base+0.18;
  M(new THREE.CylinderGeometry(R+0.02,R+0.02,0.06,40),MAT.metal,0,shellY,0,tank);
  const shell=M(new THREE.CylinderGeometry(R,R,H,48,1,true),MAT.glass,0,shellY+H/2,0,tank); shell.castShadow=false;
  [0.33,0.66].forEach(f=>{ const band=M(new THREE.TorusGeometry(R+0.005,0.018,8,56),MAT.metal,0,shellY+H*f,0,tank); band.rotation.x=Math.PI/2; });
  const rim=M(new THREE.TorusGeometry(R,0.04,10,56),MAT.metal,0,shellY+H,0,tank); rim.rotation.x=Math.PI/2;
  [0,1,2,3].forEach(i=>{ const a=i*Math.PI/2; M(new THREE.BoxGeometry(0.04,H,0.04),MAT.metal,Math.cos(a)*R,shellY+H/2,Math.sin(a)*R,tank); });
  const waterBody=M(new THREE.CylinderGeometry(R-0.03,R-0.03,1,48),MAT.water,0,0,0,tank); waterBody.castShadow=false;
  const surfGeo=new THREE.RingGeometry(0.001,R-0.03,56,8); surfGeo.rotateX(-Math.PI/2);
  const surf=M(surfGeo,MAT.waterTop,0,0,0,tank); surf.castShadow=false;
  const basePos=surfGeo.attributes.position.array.slice();
  const ladder=new THREE.Group(); ladder.position.set(R*0.72,shellY,R*0.72); ladder.rotation.y=Math.PI/4; tank.add(ladder);
  [-0.09,0.09].forEach(x=>M(new THREE.BoxGeometry(0.025,H+0.12,0.025),MAT.metal,x,H/2+0.06,0.03,ladder));
  for(let i=1;i<8;i++) M(new THREE.BoxGeometry(0.18,0.02,0.02),MAT.metal,0,i*H/8,0.03,ladder);
  const glow=new THREE.Mesh(new THREE.TorusGeometry(0.98,0.035,8,64),MAT.warnGlow); glow.rotation.x=Math.PI/2; glow.position.y=0.11; tank.add(glow);
  // trough + pipe
  const tr=new THREE.Group(); tr.position.set(0.75,0,0.95); tr.rotation.y=-Math.PI/4+0.0; c.add(tr);
  M(new THREE.BoxGeometry(1.4,0.26,0.36),MAT.metal,0,0.13,0,tr);
  const tw=M(new THREE.BoxGeometry(1.32,0.02,0.28),MAT.waterTop,0,0.24,0,tr); tw.castShadow=false;
  rod(new THREE.Vector3(-0.45+0.5,0.16,-0.35+0.45),new THREE.Vector3(0.3,0.16,0.62),0.035,MAT.dark,c);
  sheep(c,0.25,1.45,-Math.PI/4-Math.PI/2+Math.PI,{down:true});
  sheep(c,1.3,0.7,Math.PI*0.75,{down:true});
  bush(c,-1.3,1.15,0.9); bush(c,1.25,-1.25,0.8); rock(c,-1.4,0.5); flowers(c,11,10,(x,z)=>Math.hypot(x+0.45,z+0.35)<1.1||Math.abs(z-x)<0.6);
  let cur=ST.waterLevel;
  t.update=(time)=>{
    cur+=(ST.waterLevel-cur)*0.04;
    const lv = cur + Math.sin(time*0.35)*0.004;
    const hh = Math.max(0.02, H*lv);
    waterBody.scale.y = hh; waterBody.position.y = shellY+hh/2;
    surf.position.y = shellY+hh+0.002;
    const p=surfGeo.attributes.position.array;
    for(let i=0;i<p.length;i+=3){ const x=basePos[i], z=basePos[i+2], d=Math.hypot(x,z);
      p[i+1] = Math.sin(d*11 - time*2.6)*0.012*(1-d/R) + Math.sin(x*6+time*1.7)*0.006; }
    surfGeo.attributes.position.needsUpdate=true; surfGeo.computeVertexNormals();
    const st=t.mod.status; glow.visible=st!=='ok'; glow.material.color.copy(st==='alarm'?GLOW_RED:GLOW_AMBER);
    glow.material.opacity = 0.35+0.35*(0.5+0.5*Math.sin(time*2.2));
  };
}

/* 2. Цахилгаан хашаа */
const warnSignTex=canvasTex(128,96,(g,w,h)=>{ g.fillStyle='#F2C230'; g.fillRect(0,0,w,h); g.fillStyle='#1E1E1E';
  g.beginPath(); g.moveTo(w/2,8); g.lineTo(w-16,h-8); g.lineTo(16,h-8); g.closePath(); g.fill(); g.fillStyle='#F2C230';
  g.beginPath(); g.moveTo(w/2,24); g.lineTo(w-30,h-16); g.lineTo(30,h-16); g.closePath(); g.fill(); g.fillStyle='#1E1E1E';
  g.beginPath(); g.moveTo(w/2+5,32); g.lineTo(w/2-9,58); g.lineTo(w/2,58); g.lineTo(w/2-6,80); g.lineTo(w/2+10,52); g.lineTo(w/2+1,52); g.lineTo(w/2+7,32); g.closePath(); g.fill(); });
MAT.sign=new THREE.MeshStandardMaterial({map:warnSignTex,roughness:0.6,side:THREE.DoubleSide});
MAT.tape=new THREE.MeshStandardMaterial({color:C('#F0C232'),emissive:C('#F0C232'),emissiveIntensity:0.18,roughness:0.5});
MAT.path=mat('#CDB083',{roughness:1});
function buildFence(t){
  const c=t.content, E=1.45, SP=4, H1=0.28, H2=0.5;
  const corners=[[-E,-E],[E,-E],[E,E],[-E,E]], posts=[];
  for(let sd=0;sd<4;sd++){ const a=corners[sd], b=corners[(sd+1)%4]; for(let k=0;k<SP;k++){ const f=k/SP; posts.push(new THREE.Vector3(a[0]+(b[0]-a[0])*f,0,a[1]+(b[1]-a[1])*f)); } }
  const N=posts.length;
  posts.forEach((p,i)=>{ const cr=i%SP===0, w=cr?0.1:0.07; M(new THREE.BoxGeometry(w,0.66,w),MAT.woodDark,p.x,0.33,p.z,c);
    [H1,H2].forEach(h=>M(new THREE.BoxGeometry(0.06,0.035,0.06),MAT.white,p.x,h,p.z,c)); });
  const FAULT=8; const brokenG=new THREE.Group(), intactG=new THREE.Group(); c.add(brokenG,intactG);
  for(let i=0;i<N;i++){ const a=posts[i], b=posts[(i+1)%N];
    [H1,H2].forEach(h=>{ const A=new THREE.Vector3(a.x,h,a.z), B=new THREE.Vector3(b.x,h,b.z);
      if(i===FAULT){ const mid=new THREE.Vector3().lerpVectors(A,B,0.5);
        rod(A,new THREE.Vector3(mid.x+0.02,0.03,mid.z+0.07),0.017,MAT.alarm,brokenG);
        rod(B,new THREE.Vector3(mid.x-0.06,0.03,mid.z+0.05),0.017,MAT.alarm,brokenG);
        rod(A,B,0.017,MAT.tape,intactG);
      } else rod(A,B,0.017,MAT.tape,c); }); }
  // yellow warning plates on the two sides that face the viewer
  [[E+0.05,0.39,0,Math.PI/2],[-0.725,0.39,E+0.05,0]].forEach(([x,y,z,ry])=>{ const sg=M(new THREE.PlaneGeometry(0.32,0.24),MAT.sign,x,y,z,c); sg.rotation.y=ry; sg.castShadow=false; });
  // energizer on its own post, cabled to the corner
  const en=new THREE.Group(); en.position.set(-0.9,0,-0.9); en.rotation.y=Math.PI/4; c.add(en);
  M(new THREE.BoxGeometry(0.1,0.34,0.1),MAT.metal,0,0.17,0,en);
  M(new THREE.BoxGeometry(0.52,0.44,0.26),MAT.white,0,0.56,0,en);
  M(new THREE.BoxGeometry(0.36,0.13,0.02),MAT.dark,0,0.64,0.135,en);
  const bolt=new THREE.Shape(); bolt.moveTo(0.02,0.1); bolt.lineTo(-0.05,-0.01); bolt.lineTo(0,-0.01); bolt.lineTo(-0.025,-0.1); bolt.lineTo(0.055,0.02); bolt.lineTo(0.005,0.02); bolt.lineTo(0.035,0.1);
  M(new THREE.ExtrudeGeometry(bolt,{depth:0.02,bevelEnabled:false}),MAT.ochre,0,0.44,0.13,en);
  const led=M(new THREE.BoxGeometry(0.04,0.04,0.02),MAT.led,0.17,0.64,0.14,en);
  rod(new THREE.Vector3(-0.9,0.74,-0.9),new THREE.Vector3(-E,H2,-E),0.012,MAT.dark,c);
  rod(new THREE.Vector3(-0.72,0.0,-0.95),new THREE.Vector3(-0.72,0.35,-0.95),0.012,MAT.metal,c);
  rock(c,0.35,0.25); rock(c,-0.15,0.65,0.7);
  const fm=new THREE.Vector3().lerpVectors(posts[FAULT],posts[FAULT+1],0.5);
  const beacon=M(new THREE.BoxGeometry(0.12,0.12,0.12),MAT.alarm,fm.x,0.82,fm.z,c);
  const ringGeo=new THREE.RingGeometry(0.16,0.21,4,1); ringGeo.rotateX(-Math.PI/2); ringGeo.rotateY(Math.PI/4);
  const ringMat=new THREE.MeshBasicMaterial({color:C('#D8342A'),transparent:true,opacity:0.6,depthWrite:false});
  const ring=new THREE.Mesh(ringGeo,ringMat); ring.position.set(fm.x,0.02,fm.z); c.add(ring);
  const pulses=[0,1,2,3].map(()=>{ const sp=M(new THREE.BoxGeometry(0.06,0.06,0.06),MAT.spark,0,0,0,c); sp.castShadow=false; return sp; });
  const open=[]; for(let i=FAULT+1;i<=FAULT+N;i++) open.push(posts[i%N]);
  const loop=[]; for(let i=0;i<=N;i++) loop.push(posts[i%N]);
  t.update=(time)=>{
    const flt=ST.fenceFault; brokenG.visible=flt; intactG.visible=!flt; ring.visible=flt; beacon.visible=flt && Math.sin(time*7)>0.2;
    const k=(time*0.8)%1; ring.scale.setScalar(1+k*3); ringMat.opacity=0.6*(1-k);
    led.visible=Math.sin(time*5)>-0.3;
    const P=flt?open:loop;
    pulses.forEach((pp,j)=>{ const u=((time*0.12+j/4)%1)*(P.length-1); const i=Math.floor(u), f=u-i; pp.position.lerpVectors(P[i],P[i+1],f); pp.position.y=H2; });
  };
}

/* 3. Хаалга: motorised gate over a path */
const gateState={open:false,amt:0};
function buildGate(t){
  const c=t.content, g=new THREE.Group(); c.add(g);
  M(new THREE.BoxGeometry(1.1,0.012,3.3),MAT.path,0,0.006,0,g).castShadow=false;
  [[-1.7,-0.62],[0.62,1.7]].forEach(([a,b])=>{ [a,(a+b)/2,b].forEach(x=>M(new THREE.BoxGeometry(0.08,0.6,0.08),MAT.wood,x,0.3,0,g));
    [0.22,0.46].forEach(h=>M(new THREE.BoxGeometry(b-a,0.06,0.04),MAT.wood,(a+b)/2,h,0,g)); });
  const steel=mat('#5A656B',{metalness:0.4,roughness:0.45});
  M(new THREE.BoxGeometry(0.12,1.35,0.12),steel,-0.62,0.675,0,g); M(new THREE.BoxGeometry(0.12,1.35,0.12),steel,0.62,0.675,0,g);
  M(new THREE.BoxGeometry(1.36,0.1,0.14),steel,0,1.35,0,g);
  const rfidTex=canvasTex(256,96,(x,w,h)=>{ x.fillStyle='#F4F5F2'; x.fillRect(0,0,w,h); x.fillStyle='#1E3326'; x.font='bold 38px system-ui,sans-serif'; x.textAlign='center'; x.textBaseline='middle'; x.fillText('ХААЛГА',w/2-22,h/2+2); x.fillStyle='#2F6B3F'; x.fillRect(w-62,30,36,36); });
  M(new THREE.BoxGeometry(0.66,0.24,0.08),MAT.white,0,1.17,0,g);
  const pl=new THREE.Mesh(new THREE.PlaneGeometry(0.6,0.22),new THREE.MeshBasicMaterial({map:rfidTex})); pl.position.set(0,1.17,0.042); g.add(pl);
  const flashMat=new THREE.MeshStandardMaterial({color:C('#4CC46A'),emissive:C('#4CC46A'),emissiveIntensity:0.3});
  const flash=M(new THREE.BoxGeometry(0.6,0.03,0.09),flashMat,0,1.03,0,g);
  const pivot=new THREE.Group(); pivot.position.set(-0.56,0,0); g.add(pivot); const W=1.12;
  [0.16,0.4,0.64].forEach(h=>M(new THREE.BoxGeometry(W,0.05,0.045),MAT.ochre,W/2,h,0,pivot));
  M(new THREE.BoxGeometry(0.05,0.54,0.045),MAT.ochre,0.03,0.4,0,pivot); M(new THREE.BoxGeometry(0.05,0.54,0.045),MAT.ochre,W-0.03,0.4,0,pivot);
  const br=M(new THREE.BoxGeometry(Math.hypot(W,0.48),0.04,0.04),MAT.ochre,W/2,0.4,0,pivot); br.rotation.z=Math.atan2(0.48,W);
  const ar=new THREE.Shape(); ar.moveTo(0,0.24); ar.lineTo(0.19,0.02); ar.lineTo(0.07,0.02); ar.lineTo(0.07,-0.22); ar.lineTo(-0.07,-0.22); ar.lineTo(-0.07,0.02); ar.lineTo(-0.19,0.02); ar.closePath();
  const arG=new THREE.ShapeGeometry(ar); arG.rotateX(-Math.PI/2);
  const inM=mat('#2F6B3F'), outM=mat('#FFFFFF');
  const aIn=new THREE.Mesh(arG,inM); aIn.position.set(-0.25,0.014,0.95); g.add(aIn);
  const aOut=new THREE.Mesh(arG,outM); aOut.position.set(0.25,0.014,-0.95); aOut.rotation.y=Math.PI; g.add(aOut);
  const tok=new THREE.Group(); g.add(tok);
  M(new THREE.BoxGeometry(0.16,0.2,0.03),MAT.ochre,0,0,0,tok);
  const tr=new THREE.Mesh(new THREE.RingGeometry(0.17,0.2,4),new THREE.MeshBasicMaterial({color:C('#4CC46A'),transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false})); tok.add(tr);
  const tag=()=>document.querySelector('.tag[data-id="gate"] .m');
  let lastOpen=null, dir=1;
  t.update=(time)=>{
    const cyc=HL_BOOT?(ST.gateOpenReal?0.7:0):(time%10)/10; let a=0; // platform: the leaf shows the real state and stays still
    if(cyc<0.15) a=0; else if(cyc<0.27) a=(cyc-0.15)/0.12; else if(cyc<0.72) a=1; else if(cyc<0.84) a=1-(cyc-0.72)/0.12; else a=0;
    const e=a<.5?2*a*a:1-Math.pow(-2*a+2,2)/2; pivot.rotation.y = -e*1.45; gateState.amt=e;
    const open=a>0.05; if(open!==lastOpen&&HL_BOOT){ lastOpen=open; gateState.open=open; } if(open!==lastOpen){ lastOpen=open; gateState.open=open; t.mod.liveMetric=open?'Нээлттэй':'Хаалттай'; t.mod.metric=t.mod.liveMetric; const m=tag(); if(m) m.textContent=t.mod.metric; const l=document.querySelector('.mlist [data-id="gate"] .m'); if(l) l.textContent=t.mod.metric; document.querySelectorAll('[data-metric="gate"]').forEach(x=>x.textContent=t.mod.metric); }
    if(cyc<0.01) dir = Math.floor(time/10)%2?1:-1;
    const moving=cyc>0.3&&cyc<0.68; tok.visible=moving;
    const wz=(-1.3+(Math.min(Math.max(cyc,0.3),0.68)-0.3)/0.38*2.6)*dir;
    tok.position.set(dir>0?-0.25:0.25,0.5+Math.sin(time*4)*0.03,wz);
    const read=moving&&Math.abs(wz)<0.35; flashMat.emissiveIntensity=read?1.6:0.3; tr.material.opacity=read?0.9:0; tr.scale.setScalar(read?1+Math.abs(Math.sin(time*10))*0.4:1);
  };
}

/* 4. Камер */
function buildCamera(t){
  const c=t.content, pole=new THREE.Group(); pole.position.set(-0.55,0,-0.55); c.add(pole);
  M(new THREE.CylinderGeometry(0.18,0.22,0.08,16),MAT.concrete,0,0.04,0,pole);
  M(new THREE.CylinderGeometry(0.045,0.055,2.0,12),MAT.metal,0,1.0,0,pole);
  M(new THREE.BoxGeometry(0.22,0.3,0.12),MAT.white,0,0.75,0.07,pole);
  const sp=solarPanel(pole,0,0,Math.PI/4,0.45,0.32); sp.position.y=1.35; sp.scale.setScalar(0.9);
  const head=new THREE.Group(); head.position.set(0,1.98,0); pole.add(head);
  M(new THREE.BoxGeometry(0.2,0.06,0.2),MAT.metal,0,0,0,head);
  const body=new THREE.Group(); body.position.y=-0.12; body.rotation.z=-0.35; head.add(body);
  M(new THREE.BoxGeometry(0.46,0.2,0.22),MAT.white,0.12,0,0,body);
  M(new THREE.BoxGeometry(0.5,0.03,0.26),MAT.white,0.14,0.115,0,body);
  const lens=M(new THREE.CylinderGeometry(0.075,0.075,0.06,24),MAT.dark,0.37,0,0,body); lens.rotation.z=Math.PI/2;
  const rec=M(G.sphereLo,MAT.rec,0.3,0.07,0.112,body); rec.scale.setScalar(0.018);
  const coneG=new THREE.Group(); coneG.position.set(0.4,0,0); body.add(coneG);
  const coneMat=MAT.cone.clone(); const cone=new THREE.Mesh(new THREE.ConeGeometry(0.85,2.2,40,1,true),coneMat); cone.rotation.z=Math.PI/2; cone.position.x=1.1; coneG.add(cone);
  sheep(c,0.75,0.55,2.4); sheep(c,1.15,0.0,3.3); sheep(c,0.25,1.1,1.9);
  bush(c,-1.35,0.8,0.85); bush(c,1.3,-1.3,0.9); rock(c,0.2,-1.3); flowers(c,44,10,(x,z)=>Math.hypot(x+0.55,z+0.55)<0.35);
  const wf=wolf(c,1.15,1.0,-2.4); wf.visible=false;
  t.update=(time)=>{ const w=ST.wolf;
    head.rotation.y = w ? -0.74+Math.sin(time*1.4)*0.08 : -Math.PI/4 + Math.sin(time*0.45)*0.6; rec.visible = Math.sin(time*4)>0;
    wf.visible=w; if(w){ wf.position.x=1.15+Math.sin(time*0.6)*0.15; wf.position.y=Math.abs(Math.sin(time*5))*0.02; }
    coneMat.color.copy(w?CONE_RED:CONE_GREEN); coneMat.opacity = w?0.24+0.1*Math.sin(time*6):0.18; };
}

/* 5. Хашааны орчин */
function buildEnv(t){
  const c=t.content, pen=new THREE.Group(); pen.position.set(-0.15,0,-0.15); c.add(pen);
  const W=2.4, D=1.9, h=0.42, th=0.08;
  const wall=(x,z,w,d)=>{ M(new THREE.BoxGeometry(w,h,d),MAT.wood,x,h/2,z,pen);
    const cap=M(new THREE.BoxGeometry(w+0.02,0.04,d+0.02),MAT.woodDark,x,h+0.02,z,pen); };
  wall(0,-D/2,W,th); wall(-W/2,0,th,D); wall(W/2,-0.3,th,D-0.6); wall(-0.35,D/2,W-0.7,th);
  // plank seams
  for(let i=-5;i<=5;i++) M(new THREE.BoxGeometry(0.012,h,0.01),MAT.woodDark,i*0.22,h/2,D/2+0.045,pen).scale.x=1;
  // lean-to shed (саравч)
  const shed=new THREE.Group(); shed.position.set(0,0,-D/2+0.38); pen.add(shed);
  [[-1.1],[1.1]].forEach(([x])=>{ M(new THREE.BoxGeometry(0.08,0.85,0.08),MAT.woodDark,x,0.42,0.3,shed); });
  const roof=M(new THREE.BoxGeometry(W+0.2,0.06,0.95),MAT.terra,0,0.92,-0.05,shed); roof.rotation.x=0.28;
  M(new THREE.BoxGeometry(W,0.7,0.06),MAT.woodDark,0,0.6,-0.42,shed);
  sheep(pen,-0.5,0.2,0.3); sheep(pen,0.3,0.45,2.6); sheep(pen,0.55,-0.05,3.6); sheep(pen,-0.15,-0.35,1.2);
  // thermometer
  const th2=new THREE.Group(); th2.position.set(1.35,0,1.2); th2.rotation.y=Math.PI/4; c.add(th2);
  M(new THREE.BoxGeometry(0.06,0.6,0.06),MAT.metal,0,0.3,0,th2);
  M(new THREE.BoxGeometry(0.3,0.62,0.05),MAT.white,0,0.86,0.03,th2);
  M(new THREE.CylinderGeometry(0.03,0.03,0.46,10),MAT.glass,0,0.9,0.07,th2).castShadow=false;
  const fillH=0.18; M(new THREE.CylinderGeometry(0.018,0.018,fillH,8),MAT.terra,0,0.68+fillH/2,0.07,th2);
  const bulb=M(G.sphereLo,MAT.terra,0,0.64,0.07,th2); bulb.scale.setScalar(0.05);
  for(let i=0;i<5;i++) M(new THREE.BoxGeometry(0.06,0.01,0.01),MAT.dark,0.07,0.72+i*0.08,0.06,th2);
  bush(c,1.4,-1.35,0.8); rock(c,-1.45,1.3); flowers(c,55,7,(x,z)=>Math.abs(x+0.15)<1.35&&Math.abs(z+0.15)<1.1);
  t.update=null;
}

/* 6. Малын байршил (GPS): pasture boundary + location pins */
function buildGPS(t){
  const c=t.content;
  const pts=[[-1.4,-1.1],[0.15,-1.5],[1.45,-0.95],[1.3,0.6],[0.5,1.45],[-0.95,1.3],[-1.5,0.15]].map(p=>new THREE.Vector3(p[0],0,p[1]));
  const sh=new THREE.Shape(); pts.forEach((p,i)=>i?sh.lineTo(p.x,-p.z):sh.moveTo(p.x,-p.z)); sh.closePath();
  const area=new THREE.Mesh(new THREE.ShapeGeometry(sh),new THREE.MeshStandardMaterial({color:C('#A9D66C'),roughness:0.95})); area.rotation.x=-Math.PI/2; area.position.y=0.004; area.receiveShadow=true; c.add(area);
  const dashM=new THREE.MeshStandardMaterial({color:C('#2F6B3F'),roughness:0.6});
  pts.forEach((a,i)=>{ const b=pts[(i+1)%pts.length], len=a.distanceTo(b), n=Math.floor(len/0.24), ang=Math.atan2(b.x-a.x,b.z-a.z);
    for(let k=0;k<n;k++){ const f=(k+0.3)/n; const d=M(new THREE.BoxGeometry(0.05,0.03,0.13),dashM,a.x+(b.x-a.x)*f,0.02,a.z+(b.z-a.z)*f,c); d.rotation.y=ang; d.castShadow=false; } });
  // gateway mast
  const mast=new THREE.Group(); mast.position.set(-1.3,0,-1.35); c.add(mast);
  [[-0.08,-0.08],[0.08,-0.08],[0,0.09]].forEach(([x,z])=>M(new THREE.BoxGeometry(0.035,1.3,0.035),MAT.metal,x,0.65,z,mast));
  for(let i=1;i<6;i++) M(new THREE.BoxGeometry(0.2,0.02,0.2),MAT.metal,0,i*0.22,0,mast);
  M(new THREE.BoxGeometry(0.16,0.22,0.08),MAT.white,0,1.0,0.1,mast);
  const tipMat=new THREE.MeshStandardMaterial({color:C('#D9A23A'),emissive:C('#D9A23A'),emissiveIntensity:0.5}); const tip=M(new THREE.BoxGeometry(0.08,0.08,0.08),tipMat,0,1.36,0,mast);
  // location pins
  const pinMat=mat('#2F6B3F',{roughness:0.45}), headG=new THREE.SphereGeometry(0.2,24,16), tipG=new THREE.ConeGeometry(0.18,0.42,24);
  const dotG=new THREE.CircleGeometry(0.085,20), pingG=new THREE.RingGeometry(0.15,0.19,4); pingG.rotateX(-Math.PI/2); pingG.rotateY(Math.PI/4);
  const pins=[[-0.7,-0.35],[0.35,-0.8],[0.85,0.3],[-0.3,0.75],[0.15,0.0]].map(([x,z],i)=>{
    const p=new THREE.Group(); p.position.set(x,0,z); c.add(p);
    const hd=M(headG,pinMat,0,0.64,0,p); const tp=M(tipG,pinMat,0,0.42,0,p); tp.rotation.x=Math.PI;
    const dt=new THREE.Mesh(dotG,MAT.white); dt.position.set(0.145,0.64,0.145); dt.rotation.y=Math.PI/4; p.add(dt);
    const pm=new THREE.MeshBasicMaterial({color:C('#2F6B3F'),transparent:true,opacity:0.6,depthWrite:false}); const ping=new THREE.Mesh(pingG,pm); ping.position.y=0.03; p.add(ping);
    return {p,ping,pm,ph:i*0.21}; });
  t.update=(time)=>{ pins.forEach(o=>{ o.p.children[0].position.y=0.64+Math.abs(Math.sin(time*1.6+o.ph*6))*0.06; o.p.children[1].position.y=o.p.children[0].position.y-0.22; o.p.children[2].position.y=o.p.children[0].position.y;
      const k=(time*0.5+o.ph)%1; o.ping.scale.setScalar(1+k*3); o.pm.opacity=0.6*(1-k); });
    tipMat.emissiveIntensity=Math.sin(time*3)>0?1.2:0.3; };
}

/* 7. Жин ба тэжээл */
function buildFeed(t){
  const c=t.content, sc=new THREE.Group(); sc.position.set(0.35,0,0.35); sc.rotation.y=Math.PI/4; c.add(sc);
  M(new THREE.BoxGeometry(1.15,0.1,0.62),MAT.metal,0,0.05,0,sc);
  [-1,1].forEach(k=>{ [[-0.55],[0.55]].forEach(([x])=>M(new THREE.BoxGeometry(0.05,0.6,0.05),MAT.metal,x,0.36,k*0.3,sc));
    [0.35,0.6].forEach(h=>M(new THREE.BoxGeometry(1.15,0.04,0.04),MAT.metal,0,h,k*0.3,sc)); });
  sheep(sc,0,0,-Math.PI/2).position.y=0.1;
  const disp=new THREE.Group(); disp.position.set(0.0,0,0.55); sc.add(disp);
  M(new THREE.BoxGeometry(0.05,0.75,0.05),MAT.metal,0,0.37,0,disp);
  M(new THREE.BoxGeometry(0.42,0.24,0.08),MAT.white,0,0.82,0,disp);
  const scr=M(new THREE.PlaneGeometry(0.34,0.17),MAT.scaleScreen,0,0.82,0.041,disp); scr.castShadow=false;
  // hay bales
  /* square (small) hay bales, stacked */
  const baleG=new THREE.BoxGeometry(0.62,0.3,0.36), twineG=new THREE.BoxGeometry(0.025,0.305,0.365), twineM=mat('#6B4F1E');
  const mkBale=(x,y,z)=>{ const g=new THREE.Group(); g.position.set(x,y,z); M(baleG,MAT.hay,0,0,0,g); [-0.17,0.17].forEach(dx=>M(twineG,twineM,dx,0,0,g)); c.add(g); return g; };
  const bales=[mkBale(-1.0,0.15,-0.62),mkBale(-1.0,0.15,-0.22),mkBale(-1.0,0.45,-0.42),mkBale(-1.0,0.15,0.18),mkBale(-1.0,0.45,-0.02)];
  // feed hopper
  const hp=new THREE.Group(); hp.position.set(0.95,0,-0.95); c.add(hp);
  [[-0.2,-0.2],[0.2,-0.2],[-0.2,0.2],[0.2,0.2]].forEach(p=>M(new THREE.BoxGeometry(0.05,0.5,0.05),MAT.metal,p[0],0.25,p[1],hp));
  M(new THREE.ConeGeometry(0.34,0.3,24,1,false),MAT.metal,0,0.62,0,hp).rotation.x=Math.PI;
  M(new THREE.CylinderGeometry(0.34,0.34,0.55,24),MAT.ochre,0,1.05,0,hp);
  M(new THREE.ConeGeometry(0.36,0.2,24),MAT.metal,0,1.42,0,hp);
  // trough with feed
  const tr=new THREE.Group(); tr.position.set(1.25,0,0.2); tr.rotation.y=Math.PI/4+Math.PI/2; c.add(tr);
  M(new THREE.BoxGeometry(0.9,0.2,0.3),MAT.wood,0,0.1,0,tr); M(new THREE.BoxGeometry(0.82,0.02,0.22),MAT.feed,0,0.2,0,tr).castShadow=false;
  rock(c,-1.45,1.35); bush(c,-0.3,-1.4,0.7); flowers(c,77,8,(x,z)=>Math.hypot(x-0.35,z-0.35)<0.8||x<-0.7);
  t.update=()=>{ const n=ST.hayDays>=8?5:ST.hayDays>=4?3:1; bales.forEach((b,k)=>{ b.visible=k<n; }); };
}

/* 8. Дрон (идэвхжүүлээгүй) */
function buildDrone(t){
  const c=t.content, offMat=mat('#D8DCD8'), offDark=mat('#8F9792');
  const pad=new THREE.Group(); pad.position.set(0,0,0); c.add(pad);
  M(new THREE.CylinderGeometry(0.85,0.85,0.06,40),offDark,0,0.03,0,pad);
  const hMat=mat('#E8EAE6'); const H=new THREE.Group(); H.rotation.y=Math.PI/4; H.position.y=0.065; pad.add(H);
  M(new THREE.BoxGeometry(0.07,0.01,0.5),hMat,-0.17,0,0,H); M(new THREE.BoxGeometry(0.07,0.01,0.5),hMat,0.17,0,0,H); M(new THREE.BoxGeometry(0.34,0.01,0.07),hMat,0,0,0,H);
  const dr=new THREE.Group(); dr.position.set(0,0.18,0); dr.rotation.y=Math.PI/4; c.add(dr);
  M(new THREE.BoxGeometry(0.36,0.12,0.36),offMat,0,0.05,0,dr);
  [[1,1],[1,-1],[-1,1],[-1,-1]].forEach(([a,b])=>{ rod(new THREE.Vector3(0,0.06,0),new THREE.Vector3(a*0.42,0.08,b*0.42),0.025,offMat,dr);
    M(new THREE.CylinderGeometry(0.05,0.05,0.07,12),offDark,a*0.42,0.1,b*0.42,dr);
    const pr=M(new THREE.CylinderGeometry(0.2,0.2,0.008,24),new THREE.MeshStandardMaterial({color:C('#B9BEB9'),transparent:true,opacity:0.6}),a*0.42,0.14,b*0.42,dr); pr.castShadow=false; });
  [[-0.12],[0.12]].forEach(([x])=>{ M(new THREE.BoxGeometry(0.03,0.14,0.03),offDark,x,-0.07,0.12,dr); M(new THREE.BoxGeometry(0.03,0.14,0.03),offDark,x,-0.07,-0.12,dr); });
  // lock badge
  const lk=new THREE.Group(); lk.position.set(0,0.95,0); c.add(lk);
  M(new THREE.BoxGeometry(0.26,0.2,0.1),offDark,0,0,0,lk);
  const sh=M(new THREE.TorusGeometry(0.08,0.022,8,20,Math.PI),offDark,0,0.1,0,lk);
  bush(c,-1.3,1.2,0.75); rock(c,1.3,-1.25); flowers(c,88,6,(x,z)=>Math.hypot(x,z)<1);
  t.update=(time)=>{ lk.position.y=0.95+Math.sin(time*1.2)*0.04; lk.rotation.y=Math.sin(time*0.6)*0.3; };
}

/* QR code texture for the ear tag (illustrative pattern) */
function qrTex(){ return canvasTex(256,300,(g,w,h)=>{ const bg='#F7EFD9', ink='#1B1B18'; g.fillStyle=bg; g.fillRect(0,0,w,h);
  const N=25, m=10, cs=(w-2*m)/N, R=rng(2384), fin=(x,y)=>(x<8&&y<8)||(x>=N-8&&y<8)||(x<8&&y>=N-8);
  g.fillStyle=ink;
  for(let y=0;y<N;y++) for(let x=0;x<N;x++){ if(fin(x,y)) continue; const on=(x===6||y===6)?((x+y)%2===0):R()<0.47; if(on) g.fillRect(m+x*cs,m+y*cs,cs+0.6,cs+0.6); }
  [[0,0],[N-7,0],[0,N-7]].forEach(([fx,fy])=>{ g.fillStyle=ink; g.fillRect(m+fx*cs,m+fy*cs,7*cs,7*cs); g.fillStyle=bg; g.fillRect(m+(fx+1)*cs,m+(fy+1)*cs,5*cs,5*cs); g.fillStyle=ink; g.fillRect(m+(fx+2)*cs,m+(fy+2)*cs,3*cs,3*cs); });
  g.fillStyle=ink; g.font='bold 34px system-ui,sans-serif'; g.textAlign='center'; g.textBaseline='middle'; g.fillText('2384',w/2,h-24); }); }
/* 9. Малын бүртгэл (QR шошго) + Туслах */
let aiBubble=null;
function buildRegistry(t){
  const c=t.content;
  // one RFID ear tag with a QR code, on a post
  const tagG=new THREE.Group(); tagG.position.set(0.3,0,0.3); c.add(tagG);
  M(new THREE.BoxGeometry(0.42,0.06,0.42),mat('#8E9490',{roughness:0.8}),0,0.03,0,tagG);
  M(new THREE.BoxGeometry(0.08,0.5,0.08),MAT.metal,0,0.28,0,tagG);
  const ear=new THREE.Group(); ear.position.y=1.08; tagG.add(ear);
  const sh=rrShape(1.0,1.25,0.26); const hole=new THREE.Path(); hole.absarc(0,0.45,0.08,0,Math.PI*2,true); sh.holes.push(hole);
  const tg=new THREE.ExtrudeGeometry(sh,{depth:0.07,bevelEnabled:true,bevelThickness:0.03,bevelSize:0.03,bevelSegments:3,curveSegments:14}); tg.translate(0,0,-0.035);
  M(tg,MAT.ochre,0,0,0,ear);
  const qr=new THREE.Mesh(new THREE.PlaneGeometry(0.72,0.84),new THREE.MeshStandardMaterial({map:qrTex(),roughness:0.6})); qr.position.set(0,-0.08,0.068); ear.add(qr);
  const stud=M(new THREE.CylinderGeometry(0.07,0.07,0.2,18),MAT.white,0,0.45,0,ear); stud.rotation.x=Math.PI/2;
  let spin=0;
  t.update=(time)=>{ if(hoverId==='registry') spin+=0.045; else spin+=(Math.round(spin/(Math.PI*2))*Math.PI*2-spin)*0.06;
    ear.rotation.y=Math.PI/4+spin+Math.sin(time*0.7)*0.18; ear.position.y=1.08+Math.sin(time*1.1)*0.04; };
  const regUpdate=t.update;
  // AI bubble
  const b=new THREE.Group(); b.position.set(1.45,1.65,0.05); b.scale.setScalar(1.0); world.add(b);
  b.userData.id='ai'; pickables.push(b);
  const bs=new THREE.Shape(); const w=0.95,h=0.6,r=0.2,x=-w/2,y=-h/2;
  bs.moveTo(x+r,y); bs.lineTo(-0.05,y); bs.lineTo(-0.2,y-0.22); bs.lineTo(-0.22,y); bs.lineTo(x+r,y);
  bs.moveTo(x+r,y); bs.lineTo(x+w-r,y); bs.absarc(x+w-r,y+r,r,-Math.PI/2,0); bs.lineTo(x+w,y+h-r); bs.absarc(x+w-r,y+h-r,r,0,Math.PI/2); bs.lineTo(x+r,y+h); bs.absarc(x+r,y+h-r,r,Math.PI/2,Math.PI); bs.lineTo(x,y+r); bs.absarc(x+r,y+r,r,Math.PI,Math.PI*1.5);
  const shapeT=new THREE.Shape(); shapeT.moveTo(-0.12,y+0.02); shapeT.lineTo(0.06,y+0.02); shapeT.lineTo(-0.2,y-0.22); shapeT.lineTo(-0.12,y+0.02);
  const bubbleMat=new THREE.MeshStandardMaterial({color:C('#FFFFFF'),roughness:0.2,metalness:0,transparent:true,opacity:0.86});
  const body=new THREE.Mesh(new THREE.ExtrudeGeometry(rrShape(w,h,r),{depth:0.08,bevelEnabled:true,bevelThickness:0.04,bevelSize:0.04,bevelSegments:4,curveSegments:10}),bubbleMat); b.add(body);
  const tail=new THREE.Mesh(new THREE.ExtrudeGeometry(shapeT,{depth:0.08,bevelEnabled:true,bevelThickness:0.04,bevelSize:0.03,bevelSegments:3}),bubbleMat); b.add(tail);
  const inner=new THREE.Mesh(new THREE.ExtrudeGeometry(rrShape(w-0.16,h-0.16,0.13),{depth:0.02,bevelEnabled:false}),mat('#2F6B3F',{roughness:0.5})); inner.position.z=0.13; b.add(inner);
  const dots=[-0.2,0,0.2].map(dx=>{ const d=new THREE.Mesh(G.sphereLo,mat('#FFFFFF')); d.scale.setScalar(0.055); d.position.set(dx,0,0.17); b.add(d); return d; });
  aiBubble={group:b,dots};
  t.update=(time)=>{ regUpdate(time);
    dots.forEach((d,i)=>{ d.position.y = Math.max(0,Math.sin(time*4-i*0.7))*0.06; });
    b.position.y = 1.65+Math.sin(time*1.1)*0.05;
  };
}

/* build all */
const builders={water:buildWater,fence:buildFence,gate:buildGate,camera:buildCamera,env:buildEnv,gps:buildGPS,feed:buildFeed,drone:buildDrone,registry:buildRegistry};
MODULES.forEach(m=>{ const t=makeTile(m); builders[m.id](t); });

/* sky: sun / moon / clouds (not rotated with world) */
const sky=new THREE.Group(); scene.add(sky);
const sun=new THREE.Group(); sky.add(sun);
function glowTex(stops){ return canvasTex(256,256,(g,w,h)=>{ const gr=g.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2); stops.forEach(([o,c])=>gr.addColorStop(o,c)); g.fillStyle=gr; g.fillRect(0,0,w,h); }); }
const sunHalo=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex([[0,'rgba(255,240,200,1)'],[0.18,'rgba(255,222,150,.85)'],[0.45,'rgba(255,200,110,.25)'],[1,'rgba(255,190,100,0)']]),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
sunHalo.scale.setScalar(3.4); sunHalo.material.opacity=0.85; sun.add(sunHalo);
const sunWide=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex([[0,'rgba(255,230,180,.45)'],[0.5,'rgba(255,220,170,.12)'],[1,'rgba(255,220,170,0)']]),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
sunWide.scale.setScalar(6.5); sunWide.material.opacity=0.5; sun.add(sunWide);
const sunCore=new THREE.Mesh(new THREE.CircleGeometry(0.6,48),new THREE.MeshBasicMaterial({color:C('#FFE7A6')})); sunCore.position.z=0.01; sun.add(sunCore);
const moon=new THREE.Group(); sky.add(moon);
const moonHalo=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex([[0,'rgba(220,230,255,.55)'],[0.35,'rgba(200,215,255,.15)'],[1,'rgba(200,215,255,0)']]),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
moonHalo.scale.setScalar(4.5); moon.add(moonHalo);
moon.add(new THREE.Mesh(new THREE.SphereGeometry(0.7,32,24),new THREE.MeshBasicMaterial({map:canvasTex(256,256,(g,w,h)=>{ g.fillStyle='#EDE8D6'; g.fillRect(0,0,w,h); for(let i=0;i<26;i++){ const x=Math.random()*w,y=Math.random()*h,r=6+Math.random()*26; g.fillStyle='rgba(150,140,120,'+(0.12+Math.random()*0.18)+')'; g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fill(); } })})));
const craterM=new THREE.MeshBasicMaterial({color:C('#DCD5BC')});
[[0.2,0.18,0.12],[-0.25,-0.1,0.09],[0.05,-0.3,0.07]].forEach(p=>{ const cr=new THREE.Mesh(new THREE.CircleGeometry(p[2],16),craterM); cr.position.set(p[0],p[1],0.69); moon.add(cr); });
const cloudMat=new THREE.MeshStandardMaterial({color:C('#FFFFFF'),roughness:1});
function cloud(s){ const g=new THREE.Group(); [[0,0,0,0.5],[0.5,-0.1,0,0.38],[-0.5,-0.12,0,0.36],[0.15,0.25,0,0.36]].forEach(p=>{ const m=new THREE.Mesh(G.sphere,cloudMat); m.position.set(p[0],p[1],p[2]); m.scale.setScalar(p[3]); g.add(m); }); g.scale.setScalar(s); sky.add(g); return g; }
const clouds=[cloud(1),cloud(0.75)]; clouds.forEach(cl=>cl.scale.setScalar(0));
function placeSky(){
  // screen-space anchors: convert (right, up) offsets into world using camera basis
  const right=new THREE.Vector3(1,0,-1).normalize(), up=new THREE.Vector3(-1,2,-1).normalize(), fwd=CAM_DIR.clone().negate();
  const at=(r,u,d=-6)=>camTarget.clone().addScaledVector(right,r).addScaledVector(up,u).addScaledVector(fwd,-d);
  const hw=(camera.right-camera.left)/2/zoom, hh=(camera.top-camera.bottom)/2/zoom;
  const sp=at(hw*0.36, hh*0.6); sun.position.copy(sp); moon.position.copy(sp);
  sun.quaternion.copy(camera.quaternion); moon.quaternion.copy(camera.quaternion);
  clouds.forEach((cl,i)=>{ cl.userData.base = at(-hw*0.45+i*hw*0.35, hh*(0.5-i*0.12)); cl.quaternion.copy(camera.quaternion); });
}

/* ---------- day / night ---------- */
let phaseMode='auto', phase='day';
function computePhase(){ const h=new Date().getHours(); if(h>=20||h<6) return 'night'; if(h>=18) return 'dusk'; if(h<8) return 'dusk'; return 'day'; }
function applyPhase(){
  phase = phaseMode==='auto'?computePhase():phaseMode;
  const root=document.documentElement; root.dataset.phase=phase; root.dataset.theme = phase==='night'?'dark':'light';
  if(!/pal-[a-n]/.test(location.hash)) root.dataset.pal = phase==='night'?'n':'b';
  const night=phase==='night', dusk=phase==='dusk';
  sun.visible=!night; moon.visible=night;
  hemi.intensity = night?0.3:dusk?0.55:0.62; hemi.color.set(night?0x9fb3d9:0xffffff); hemi.groundColor.set(night?0x2d2a3a:0x9c8a6a);
  sunLight.intensity = night?0.4:dusk?0.9:1.05; sunLight.color.set(night?0xa9c1ff:dusk?0xffc996:0xfff3e0);
  fill.intensity = night?0.1:0.22;
  MAT.doorGlow.emissiveIntensity = night?1.4:0;
  cloudMat.color.copy(C(night?'#5D6A86':'#FFFFFF'));
}

/* ---------- UI: counts, labels, panel ---------- */
const countsEl=document.getElementById('counts'), alertsEl=document.getElementById('alerts');
countsEl.addEventListener('click',e=>{ const b=e.target.closest('[data-go]'); if(b) select(b.dataset.go); });
const CHECK_SVG='<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="9" fill="currentColor"/><path d="M5 9.4l2.7 2.6L13 6.4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const labelsEl=document.getElementById('labels');
MODULES.forEach(m=>{ const b=document.createElement('button'); b.className='tag '+m.status; b.dataset.id=m.id;
  b.innerHTML=`<span class="dot" style="background:${STATUS_DOT[m.status]}"></span><span class="n">${m.name}</span><span class="m">${m.metric}</span>`;
  b.setAttribute('aria-label',`${m.name}: ${m.metric}, ${STATUS_TEXT[m.status]}`);
  b.addEventListener('click',()=>openOr(m.id,b)); labelsEl.appendChild(b); tiles[m.id].label=b; });

const mlist=document.getElementById('mlist');
mlist.innerHTML='<div class="alerts" id="malerts"></div><div class="mrows">'+MODULES.map(m=>`<button class="${m.status}" data-id="${m.id}"><span class="dot" style="background:${STATUS_DOT[m.status]}"></span><span class="n">${m.name}</span><span class="m">${m.metric}</span></button>`).join('')+'</div>';
mlist.addEventListener('click',e=>{ const b=e.target.closest('.mrows button'); if(b) openOr(b.dataset.id,b); });
document.addEventListener('click',e=>{ const b=e.target.closest('.al[data-id]'); if(!b) return; const id=b.dataset.id;
  if(hasPage(id)){ deselect(); goModule(id,b); return; } /* alert → straight to the problem on the module page */
  if(selected!==id) select(id); });
const panel=document.getElementById('panel'), pTitle=document.getElementById('pTitle'), pStatus=document.getElementById('pStatus'), pBody=document.getElementById('pBody'), pAction=document.getElementById('pAction');
let selected=null;
function select(id){
  if(selected===id){ deselect(); return; }
  selected=id;
  renderPanel(id);
  panel.classList.add('open'); document.body.classList.toggle('panel-open',!isNarrow()); panel.setAttribute('aria-hidden','false');
  Object.values(tiles).forEach(t=>{ t.liftGoal = t.mod.id===id?0.35:0; t.label.classList.toggle('sel',t.mod.id===id); });
  document.querySelectorAll('.gcard').forEach(c=>c.classList.toggle('sel',c.dataset.id===id));
  const t=tiles[id];
  if(isNarrow()){ const p=new THREE.Vector3(); (t?t.group:aiBubble.group).getWorldPosition(p); p.y=-0.4; camTargetGoal.copy(p); zoomGoal=2.1; }
  else { viewShiftGoal = 1; zoomGoal = 0.92; }
}
/* next steps: every problem comes with what to do about it */
let pumpT=null;
function pumpOn(){ showToast('Насос ажиллаж байна, сав дүүргэж байна'); clearInterval(pumpT);
  pumpT=setInterval(()=>{ ST.waterLevel=Math.min(0.9,ST.waterLevel+0.02); refresh(); if(ST.waterLevel>=0.9){ clearInterval(pumpT); showToast('Сав 90% дүүрлээ, насос өөрөө зогслоо'); } },250); }
const NEXT={
  water:[{l:'Насосыг алсаас асаах',ctl:true,c:()=>({title:'Худгийн насосыг асаах уу?',lead:'Худгаас савыг дүүргэнэ.',rows:[['Үйлдэл','Насос асаж, сав 90% хүрмэгц өөрөө зогсоно'],['Хугацаа','≈ 40 минут'],['Нөлөө','≈ 1.4 кВт·ц цахилгаан. Нарны батерей 64% → 41%'],['Эрсдэл','Худагт ус багасвал түвшний мэдрэгч насосыг зогсооно',1],['Буцаах','Хүссэн үедээ зогсоож болно']],ok:'Насос асаах',run:pumpOn})},
         {l:'Худаг руу чиглэл авах',run:()=>showToast('Газрын зураг дээр худаг руу чиглэл гарна')}],
  fence:[{l:'Тасарсан газрыг газрын зураг дээр харах',run:()=>showToast(`${FENCE_PLACE}: газрын зураг нээгдэнэ`)},
         {l:'Туслах малчинд мэдэгдэх',c:()=>({title:'Бат-д мэдэгдэх үү?',lead:'Тасарсан газрын байршил, зургийг илгээнэ.',rows:[['Хэнд','Бат, туслах малчин'],['Сувгаар','Апп мэдэгдэл ба SMS'],['Буцаах','Илгээсэн мессежийг буцаах боломжгүй',1]],ok:'Илгээх',run:()=>showToast('Бат-д мэдэгдэл илгээлээ')})}],
  camera:[{l:'Шууд дүрс үзэх',run:()=>showToast('Камер 2-ын шууд дүрс нээгдэнэ')},
          {l:'Гэрэл, дуут дохио асаах',ctl:true,c:()=>({title:'Гэрэл, дуут дохио асаах уу?',lead:'Чоно үргээх зорилготой.',rows:[['Үйлдэл','Баруун талын 2 гэрэл, дуут дохио асна'],['Хугацаа','5 минут, дараа нь өөрөө унтарна'],['Эрсдэл','Хашаан доторх мал үргэж болзошгүй',1],['Буцаах','Хүссэн үедээ унтрааж болно']],ok:'Асаах',run:()=>showToast('Гэрэл, дуут дохио 5 минут ажиллана')})},
          {l:'Хөршүүдэд сэрэмжлүүлэх',c:()=>({title:'Хөршүүдэд сэрэмжлүүлэх үү?',lead:'Ойролцоох айлуудад чоно илэрсэн тухай мэдэгдэнэ.',rows:[['Хэнд','3 айл, 5 км дотор'],['Агуулга','Байршил, цаг, камерын зураг'],['Буцаах','SMS илгээсний дараа буцаах боломжгүй',1]],ok:'Илгээх',run:()=>showToast('3 айлд сэрэмжлүүлэг илгээлээ')})}],
  feed:[{l:'Өвсний нөөцийг тооцоолох',run:()=>goModule('feed')},
        {l:'Өвс хэд хоног хүрэхийг тооцох',run:()=>select('ai')}]
};
const modal=document.getElementById('modal'); let modalRun=null, modalBack=null;
function confirmBox(o){ document.getElementById('mTitle').textContent=o.title; document.getElementById('mLead').textContent=o.lead||'';
  document.getElementById('mRows').innerHTML=o.rows.map(r=>`<div class="mrow${r[2]?' risk':''}"><span>${r[0]}</span><b>${r[1]}</b></div>`).join('');
  document.getElementById('mOk').textContent=o.ok; modalRun=o.run; modalBack=document.activeElement; modal.hidden=false; document.getElementById('mOk').focus(); }
function closeModal(){ modal.hidden=true; if(modalBack&&modalBack.focus) modalBack.focus(); }
document.getElementById('mCancel').addEventListener('click',closeModal);
document.getElementById('mOk').addEventListener('click',()=>{ const r=modalRun; closeModal(); if(r) r(); });
modal.addEventListener('click',e=>{ if(e.target===modal) closeModal(); });
function runStep(id,i){ const s=NEXT[id][i]; if(s.ctl&&ROLE!=='owner') return; if(s.c) confirmBox(s.c()); else s.run(); }
function renderPanel(id){
  const mod=MODULES.find(m=>m.id===id); const d=DETAIL[id]();
  const st=d.status||(mod&&mod.status)||'ok';
  pTitle.textContent=d.title||mod.name; pStatus.className='status '+st; pStatus.textContent=STATUS_TEXT[st];
  const a=mod&&alertFor(mod);
  const pre=a?`<div class="abox ${mod.status}"><b>${a.title}</b><span>${a.sub}. Эхэлсэн ${a.time}${ST.ack[id]?', хүлээн авсан':''}</span></div>`:'';
  const nx=a&&NEXT[id];
  const steps=nx?`<div class="steps"><h4>Дараагийн алхам</h4>${nx.map((s,i)=>`<button data-step="${i}" ${s.ctl&&ROLE!=='owner'?'disabled':''}>${s.l}<span aria-hidden="true">›</span></button>`).join('')}${ROLE!=='owner'&&nx.some(s=>s.ctl)?'<div class="why">Танд зөвхөн харах эрх байгаа тул төхөөрөмж удирдах боломжгүй. Эзэнд мэдэгдэнэ үү.</div>':''}</div>`:'';
  pBody.innerHTML=pre+steps+`<p class="lead">${d.lead}</p>${d.body}`+(a?`<button class="ghost" data-resolve="${id}">Шийдвэрлэсэн гэж тэмдэглэх</button>`:'');
  const note=document.getElementById('ackNote');
  if(a && !ST.ack[id]){ pAction.textContent='Хүлээн авлаа'; pAction.dataset.ack='1'; note.textContent='Анивчилт зогсож, гэр бүлийн бусад гишүүдэд хүлээн авсан гэж харагдана. Асуудал шийдэгдэх хүртэл улаан хэвээр үлдэнэ.'; }
  else { pAction.textContent=d.action; delete pAction.dataset.ack; note.textContent=''; }
  pAction.disabled = !!mod && mod.status==='off' && ROLE!=='owner';
  pAction.dataset.id=id;
  const setSec={water:'thresh',fence:'thresh',feed:'thresh',env:'thresh',gate:'devices',camera:'devices',gps:'devices',registry:'devices'}[id];
  if(setSec) pBody.insertAdjacentHTML('beforeend',`<button class="ghost" data-settings="${setSec}">Модулийн тохиргоо</button>`);
}
function deselect(){ selected=null; panel.classList.remove('open'); document.body.classList.remove('panel-open'); panel.setAttribute('aria-hidden','true');
  Object.values(tiles).forEach(t=>{ t.liftGoal=0; t.label.classList.remove('sel'); }); document.querySelectorAll('.gcard.sel').forEach(c=>c.classList.remove('sel')); camTargetGoal.set(0,-0.6,0); zoomGoal=1; viewShiftGoal=0; }
document.getElementById('pClose').addEventListener('click',deselect);
document.getElementById('wxBtn').addEventListener('click',()=>select('weather'));
document.getElementById('alertBtn').addEventListener('click',()=>select('weather'));
addEventListener('keydown',e=>{ if(e.key==='Escape'){ if(modOpen){ closeModule(); return; } if(!modal.hidden){ closeModal(); return; } if(!settingsEl.hidden){ closeSettings(); return; } deselect(); }
  if(e.target.closest && e.target.closest('input,textarea')) return;
  if(e.key==='ArrowRight') setMode('grid'); if(e.key==='ArrowLeft') setMode('main'); });

/* ---------- data panels view (second page) ---------- */
const ORDER={alarm:0,warn:1,ok:2,off:3};
const ggrid=document.getElementById('ggrid'), gridView=document.getElementById('gridview');
const views=[];
const PANEL_SUB={water:'Түвшин, 24 цагийн хэрэглээ',fence:'Хэсэг бүрийн хүчдэл, кВ',gate:'Цагаар нэвтэрсэн мал, өнөөдөр ба өчигдөр',
  registry:'Зүйлээр, нийт толгой',env:'Хашаан дотор ба гадна, °C, 24 цаг',gps:'Хүзүүвчтэй мал, бэлчээрийн хил',
  feed:'Өвсний нөөц, дундаж жин',camera:'3 камер, AI илрүүлэлт',drone:'Нэмэлт модуль'};
const BADGE={ok:'ХЭВИЙН',warn:'АНХААР',alarm:'АЮУЛ',off:'ИДЭВХГҮЙ'};
const PANEL_ORDER=['water','fence','gate','registry','env','gps','feed','camera','drone'];
const HAS_SEC=['water','gate','env','feed'], OPEN=new Set();
const SUM={water:m=>{ const h=waterHours(); return m.status==='alarm'?`Малд ${fmtDur(h)} хүрэх ус үлдлээ. Яаралтай дүүргэнэ үү.`:m.status==='warn'?`${untilTx(h)} гэхэд дуусна.`:`Хангалттай, ${fmtDur(h)} хүрнэ.`; },
  fence:m=>m.status==='alarm'?`${FENCE_PLACE} тасарсан. Тэр хэсэгт гүйдэл алга.`:'Бүх хэсэгт хүчдэл хэвийн.',
  gate:()=>'Өнөөдөр 146 мал орж, 151 гарсан. 5 мал одоо гадаа байна.',
  registry:()=>'1 284 толгой. Энэ сард 12 шинэ бүртгэл.',
  env:()=>'Хашаанд −1°, гадна −6°. Хөлдөх аюулгүй.',
  gps:()=>'20 хүзүүвч бүгд бэлчээрийн хил дотор.',
  feed:m=>m.status==='ok'?`Хангалттай, ${ST.hayDays} хоногийн өвс.`:`${ST.hayDays} хоногийн өвс үлдлээ. Шуурганаас өмнө захиална уу.`,
  camera:m=>m.status==='alarm'?'Камер 2-т чоно илэрлээ, хоньдоос ≈ 120 м.':'3 камер бичиж байна. Чоно, хүн илрээгүй.',
  drone:()=>'Идэвхжүүлээгүй нэмэлт модуль.'};
const BENTO=[['water','b-water'],['fence',''],['gate',''],['camera','b-camera'],['gps','b-gps'],['registry',''],['env',''],['feed',''],['drone','']];
const OLD_PANELS=PANEL_ORDER.map(id=>{ const m=MODULES.find(x=>x.id===id);
  return `<article class="pnl gcard ${m.status}" data-id="${id}" tabindex="0" aria-label="${m.name}"><div class="ph2"><div><h3>${m.name}</h3><p>${PANEL_SUB[id]}</p></div><span class="badge ${m.status}">${BADGE[m.status]}</span></div><p class="sum" id="sum-${id}"></p><span class="upd" id="upd-${id}"></span><div class="viz" id="viz-${id}"></div><div class="lg2" id="lg-${id}"></div>${HAS_SEC.includes(id)?`<button class="more2" data-more="${id}">Графикийг харах</button>`:''}<span class="tip2" id="tip-${id}"></span></article>`; }).join('');
function gateTipShow(btn){ const pnl=btn.closest('.pnl'), tip=pnl.querySelector('.tip2'), r=btn.getBoundingClientRect(), pr=pnl.getBoundingClientRect();
  ggrid.querySelectorAll('.gseg').forEach(b=>b.classList.toggle('on',b===btn)); tip.textContent=gateTip(+btn.dataset.gate);
  tip.style.left=(r.left+r.width/2-pr.left)+'px'; tip.style.top=(r.top-pr.top)+'px'; tip.style.opacity=1; }
ggrid.addEventListener('pointerover',e=>{ const g=e.target.closest('.gseg'); if(g) gateTipShow(g); });
ggrid.addEventListener('focusin',e=>{ const g=e.target.closest('.gseg'); if(g) gateTipShow(g); });
ggrid.addEventListener('pointerout',e=>{ const g=e.target.closest('.gseg'); if(g&&!g.contains(e.relatedTarget)){ g.classList.remove('on'); g.closest('.pnl').querySelector('.tip2').style.opacity=0; } });
ggrid.addEventListener('click',e=>{ const on=e.target.closest('[data-on]'); if(on){ activateModule(on.dataset.on); return; }
  if(e.target.closest('button[data-act]')){ const p=e.target.closest('.pnl'); activateModule(p?p.dataset.id:'drone'); return; }
  const gt=e.target.closest('.gseg'); if(gt){ e.stopPropagation(); gateTipShow(gt); return; }
  const mb=e.target.closest('[data-more]'); if(mb){ const id=mb.dataset.more, el=mb.closest('.pnl'); el.classList.toggle('open'); OPEN[el.classList.contains('open')?'add':'delete'](id); mb.textContent=el.classList.contains('open')?'Графикийг нуух':'Графикийг харах'; return; } const c=e.target.closest('.pnl'); if(c) openOr(c.dataset.id,c); });
ggrid.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){ const c=e.target.closest('.pnl'); if(c&&e.target===c){ e.preventDefault(); openOr(c.dataset.id,c); } } });

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const nowH=()=>{ const d=new Date(); return d.getHours()+d.getMinutes()/60; };
const scaleL=(v,a,b,A,B)=>A+(v-a)/(b-a)*(B-A);
function axisY(x0,x1,ys,min,max,y0,y1,fmt){ return ys.map(v=>{ const y=scaleL(v,min,max,y1,y0); return `<line x1="${x0}" x2="${x1}" y1="${y}" y2="${y}" stroke="var(--g-grid)"/><text x="${x0-6}" y="${y+3}" text-anchor="end">${fmt?fmt(v):v}</text>`; }).join(''); }
function pathOf(pts){ return pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' '); }

/* water */
function vizWater(){ const m=MODULES.find(x=>x.id==='water'), st=m.status, col=st==='alarm'?'var(--c-red)':st==='warn'?'var(--c-amber)':'var(--c-water)';
  const days=(ST.waterLevel*20/4.1).toFixed(1); const hours=Array.from({length:24},(_,i)=>{ const h=i; return 0.05+0.25*Math.max(0,Math.sin((h-6)/12*Math.PI))+(h===8||h===18?0.12:0); });
  const mx=Math.max(...hours);
  return `<svg viewBox="0 0 120 170" style="width:118px;flex:none" role="img" aria-label="Савны түвшин ${m.info.pct}%">
      <defs><clipPath id="tankClip"><rect x="10" y="12" width="100" height="148" rx="12"/></clipPath></defs>
      <rect x="10" y="12" width="100" height="148" rx="12" fill="var(--g-grid)" stroke="${col}" stroke-width="2"/>
      <g clip-path="url(#tankClip)"><path id="wv1" fill="${col}" opacity=".35"/><path id="wv2" fill="${col}" opacity=".85"/></g>
      ${[0.25,0.5,0.75].map(f=>`<line x1="10" x2="18" y1="${160-148*f}" y2="${160-148*f}" stroke="var(--g-mut)"/>`).join('')}
      <rect x="44" y="4" width="32" height="9" rx="2" fill="var(--g-mut)"/>
      <text id="wvPct" x="60" y="92" text-anchor="middle" style="font:600 26px var(--mono);fill:var(--g-ink)">${m.info.pct}%</text></svg>
    <div class="st2"><div><small>Нөөц</small><b>${m.info.m3} / 20 м³</b></div><div><small>Хүрэх хугацаа</small><b class="${st==='ok'?'':st}">${fmtDur(waterHours())}</b></div>
      <div class="sec"><small>24 цагийн хэрэглээ</small><svg viewBox="0 0 150 40" style="width:150px">${hours.map((v,i)=>`<rect x="${i*6.2}" y="${40-v/mx*36}" width="4.6" height="${v/mx*36}" rx="1" fill="${i<=Math.floor(nowH())?'var(--c-water)':'var(--g-grid)'}"/>`).join('')}</svg></div></div>`; }
const LG={water:`<span><i style="background:var(--c-water)"></i>Хангалттай</span><span><i style="background:var(--c-amber)"></i>Удахгүй дуусна</span><span><i style="background:var(--c-red)"></i>Яаралтай дүүргэ</span>`};

/* fence */
function vizFence(){ const f=ST.fenceFault; const segs=[['Хойд хашаа',7.9],['Зүүн хашаа',7.2],['Урд хашаа',f?0:6.9]];
  const W=300, x0=92, sc=v=>x0+v/10*(W-x0-30);
  const rows=segs.map(([n,v],i)=>{ const y=18+i*30, c=v===0?'var(--c-red)':v<4?'var(--c-amber)':'var(--c-green)';
    return `<text x="${x0-8}" y="${y+9}" text-anchor="end" style="fill:var(--g-ink2);font-size:10.5px">${n}</text><rect x="${x0}" y="${y}" width="${Math.max(3,sc(v)-x0)}" height="12" rx="2" fill="${c}"/><text x="${Math.max(sc(v),x0+3)+6}" y="${y+10}" style="fill:${v===0?'var(--c-red)':'var(--g-ink2)'}">${v===0?'0 кВ, тасарсан':v.toFixed(1)+' кВ'}</text>`; }).join('');
  return `<div style="width:100%"><div style="display:flex;align-items:baseline;gap:10px;margin-bottom:6px"><span class="big">8.2<small style="font-size:16px"> кВ</small></span><span style="font-size:13px;color:var(--g-ink2)">энергизаторын гаралт</span></div>
    <svg viewBox="0 0 ${W} 120"><line x1="${sc(4)}" x2="${sc(4)}" y1="8" y2="102" stroke="var(--c-amber)" stroke-dasharray="3 3"/><text x="${sc(4)}" y="116" text-anchor="middle">4 кВ-оос доош бол мал мэдрэхгүй</text>${rows}
    <circle id="fpulse" r="3.5" fill="var(--c-ochre)"/></svg></div>`; }
LG.fence=`<span><i style="background:var(--c-green)"></i>Хэвийн</span><span><i style="background:var(--c-amber)"></i>Сул, мал мэдрэхгүй</span><span><i style="background:var(--c-red)"></i>Тасарсан</span>`;

/* gate: hourly passes, today vs yesterday */
const gateCurve=(h,k)=>Math.max(0,38*Math.exp(-((h-8.2)**2)/1.4)+30*Math.exp(-((h-18.8)**2)/1.6)+4*k+3*Math.sin(h*1.7+k));
function vizGate(){ const nh=nowH(), X=h=>scaleL(h,6,22,34,300), Y=v=>scaleL(v,0,50,112,10);
  const yd=[], td=[]; for(let h=6;h<=22;h+=0.25){ yd.push([X(h),Y(gateCurve(h,1))]); if(h<=nh) td.push([X(h),Y(gateCurve(h,0))]); }
  const lp=td[td.length-1]; const open=gateState.open;
  return `<div style="width:100%"><div style="display:flex;align-items:center;gap:14px;margin-bottom:4px">
      <svg viewBox="0 0 44 30" style="width:44px;flex:none"><rect x="1" y="2" width="4" height="27" fill="var(--g-ink2)"/><rect x="39" y="2" width="4" height="27" fill="var(--g-ink2)"/><g id="gleaf" style="transform-origin:5px 15px;transition:transform .6s"><rect x="5" y="7" width="34" height="3" fill="var(--c-ochre)"/><rect x="5" y="15" width="34" height="3" fill="var(--c-ochre)"/><rect x="5" y="23" width="34" height="3" fill="var(--c-ochre)"/></g></svg>
      <span class="big" id="gstate" style="font-size:24px">${open?'Нээлттэй':'Хаалттай'}</span>
      <span style="margin-left:auto;text-align:right;font-size:12.5px;color:var(--g-ink2)">Орсон <b style="color:var(--g-ink)">146</b><br>Гарсан <b style="color:var(--g-ink)">151</b></span></div>
    <div class="sec"><svg viewBox="0 0 310 128" data-hover="gate">${axisY(34,300,[0,25,50],0,50,10,112)}
      <path d="${pathOf(yd)}" fill="none" stroke="var(--g-mut)" stroke-dasharray="4 3" stroke-width="1.4"/>
      ${td.length>1?`<path d="${pathOf(td)} L${lp[0]} 112 L34 112Z" fill="var(--c-blue)" opacity=".14"/><path d="${pathOf(td)}" fill="none" stroke="var(--c-blue)" stroke-width="2"/><circle cx="${lp[0]}" cy="${lp[1]}" r="4" fill="var(--c-blue)"/><circle id="glive" cx="${lp[0]}" cy="${lp[1]}" r="4" fill="none" stroke="var(--c-blue)"/>`:''}
      ${[6,10,14,18,22].map(h=>`<text x="${X(h)}" y="124" text-anchor="middle">${h}:00</text>`).join('')}
      <line id="gcross" y1="10" y2="112" stroke="var(--g-mut)" opacity="0"/></svg><div class="lg2"><span><i class="ln" style="background:var(--c-blue)"></i>Өнөөдөр</span><span><i class="ln" style="background:var(--g-mut)"></i>Өчигдөр</span></div></div></div>`; }
LG.gate='';

/* registry donut */
const SPECIES=[['Хонь',812,'var(--c-cream)'],['Ямаа',356,'var(--c-brown)'],['Үхэр',74,'var(--c-dark)'],['Адуу',42,'var(--c-terra)']];
function vizRegistry(){ const tot=SPECIES.reduce((s,x)=>s+x[1],0); let a0=-Math.PI/2; const R1=58,R0=38,cx=70,cy=70;
  const arcs=SPECIES.map(([n,v,c],i)=>{ const a1=a0+v/tot*Math.PI*2-0.02; const L=a1-a0>Math.PI?1:0;
    const p=`M${cx+R1*Math.cos(a0)} ${cy+R1*Math.sin(a0)} A${R1} ${R1} 0 ${L} 1 ${cx+R1*Math.cos(a1)} ${cy+R1*Math.sin(a1)} L${cx+R0*Math.cos(a1)} ${cy+R0*Math.sin(a1)} A${R0} ${R0} 0 ${L} 0 ${cx+R0*Math.cos(a0)} ${cy+R0*Math.sin(a0)}Z`; a0=a1+0.02;
    return `<path d="${p}" fill="${c}" data-i="${i}" class="seg" style="transition:transform .2s;transform-origin:${cx}px ${cy}px"/>`; }).join('');
  return `<svg viewBox="0 0 140 140" style="width:150px;flex:none" data-hover="donut"><g id="donut" style="transform-origin:70px 70px">${arcs}</g>
      <text id="dnum" x="70" y="72" text-anchor="middle" style="font:600 22px var(--mono);fill:var(--g-ink)">${tot.toLocaleString('mn-MN').replace(/,/g,' ')}</text><text id="dlab" x="70" y="88" text-anchor="middle">ТОЛГОЙ</text></svg>
    <div class="st2" style="gap:8px">${SPECIES.map(([n,v,c])=>`<div style="display:flex;align-items:center;gap:8px"><i style="width:11px;height:11px;border-radius:2px;background:${c};display:inline-block"></i><b style="font-size:15px">${n}</b><span style="margin-left:auto;font:500 13px var(--mono);color:var(--g-ink2)">${v}</span></div>`).join('')}
      <div style="font-size:12px;color:var(--g-mut);margin-top:4px">Энэ сард +12 шинэ бүртгэл</div></div>`; }
LG.registry='';

/* environment temps */
const tIn=h=>-2+3.4*Math.sin((h-9)/24*Math.PI*2)-0.6, tOut=h=>-8+6*Math.sin((h-9)/24*Math.PI*2);
function vizEnv(){ const X=h=>scaleL(h,0,24,30,300), Y=v=>scaleL(v,-16,6,112,10);
  const pi=[],po=[]; for(let h=0;h<=24;h+=0.5){ pi.push([X(h),Y(tIn(h))]); po.push([X(h),Y(tOut(h))]); } const nh=nowH();
  return `<div style="width:100%"><div style="display:flex;gap:22px;margin-bottom:4px"><div><span class="big" style="color:var(--c-ochre)">${tIn(nh).toFixed(0).replace('-','−')}°</span><div style="font-size:12px;color:var(--g-ink2)">хашаанд</div></div>
      <div><span class="big" style="color:var(--c-blue)">${tOut(nh).toFixed(0).replace('-','−')}°</span><div style="font-size:12px;color:var(--g-ink2)">гадна</div></div><div><span class="big" style="font-size:24px">68%</span><div style="font-size:12px;color:var(--g-ink2)">чийгшил</div></div></div>
    <div class="sec"><svg viewBox="0 0 310 128" data-hover="env">${axisY(30,300,[-15,-5,0,5],-16,6,10,112,v=>v===0?'0°':String(v).replace('-','−')+'°')}
      <line x1="30" x2="300" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--c-blue)" stroke-dasharray="3 3" opacity=".6"/><text x="300" y="${Y(0)-4}" text-anchor="end">ХӨЛДӨХ ЦЭГ</text>
      <path d="${pathOf(po)}" fill="none" stroke="var(--c-blue)" stroke-width="1.8"/><path d="${pathOf(pi)}" fill="none" stroke="var(--c-ochre)" stroke-width="2"/>
      <line x1="${X(nh)}" x2="${X(nh)}" y1="10" y2="112" stroke="var(--g-mut)" stroke-dasharray="2 3"/><circle cx="${X(nh)}" cy="${Y(tIn(nh))}" r="3.5" fill="var(--c-ochre)"/><circle cx="${X(nh)}" cy="${Y(tOut(nh))}" r="3.5" fill="var(--c-blue)"/>
      ${[0,6,12,18,24].map(h=>`<text x="${X(h)}" y="124" text-anchor="middle">${h}:00</text>`).join('')}<line id="ecross" y1="10" y2="112" stroke="var(--g-mut)" opacity="0"/></svg><div class="lg2"><span><i class="ln" style="background:var(--c-ochre)"></i>Хашаанд</span><span><i class="ln" style="background:var(--c-blue)"></i>Гадна</span></div></div></div>`; }
LG.env='';

/* gps mini map */
const GPOLY=[[95,80],[560,96],[1000,70],[1392,92],[1365,380],[1372,700],[1350,1040],[860,1022],[520,1030],[205,1012],[120,800],[70,600],[110,400],[60,240]];
const GDOTS=Array.from({length:20},(_,i)=>({a:i*1.7,r:0.2+((i*37)%10)/14,h:i%5}));
function vizGPS(){ const P=([x,y])=>[10+x/1400*200,6+y/1060*150];
  return `<svg viewBox="0 0 220 165" style="width:220px;flex:none"><path d="${pathOf(GPOLY.map(P))}Z" fill="color-mix(in srgb,var(--c-green) 12%,transparent)" stroke="var(--c-ochre)" stroke-width="1.6"/>
      <rect x="${P([1160,875])[0]}" y="${P([1160,875])[1]}" width="19" height="15" fill="none" stroke="var(--g-ink2)" stroke-dasharray="2 2"/>
      <g id="gdots">${GDOTS.map(()=>'<circle r="3.2" fill="var(--c-green)" stroke="var(--g-panel)" stroke-width="1"/>').join('')}</g></svg>
    <div class="st2"><div><small>Бэлчээрт</small><b id="gpsIn">7</b></div><div><small>Өвөлжөөнд</small><b id="gpsCamp">13</b></div><div><small>Хилээс гадна</small><b>0</b></div><div><small>Хүзүүвч</small><b>20 / 20 онлайн</b></div></div>`; }
LG.gps=`<span><i style="background:var(--c-green)"></i>Хүрээнд</span><span><i style="background:var(--c-red)"></i>Гадна</span><span><i class="ln" style="background:var(--c-ochre)"></i>Хил</span>`;

/* feed */
function vizFeed(){ const d=ST.hayDays, st=d<4?'alarm':d<8?'warn':'ok', col=st==='alarm'?'var(--c-red)':st==='warn'?'var(--c-amber)':'var(--c-green)';
  const wk=[41.2,42,42.6,43.5,44.1,45,45.4,46.3,47,47.5,48.1,48.6], X=i=>scaleL(i,0,11,30,300), Y=v=>scaleL(v,40,50,96,10);
  const pts=wk.map((v,i)=>[X(i),Y(v)]);
  return `<div style="width:100%"><div style="display:flex;align-items:baseline;justify-content:space-between"><span><span class="big ${st==='ok'?'':st}">${d}</span> <span style="font-size:14px;color:var(--g-ink2)">хоногийн өвс</span></span><span style="font:500 12px var(--mono);color:var(--g-ink2)">${(d*0.133).toFixed(1)} т</span></div>
    <svg viewBox="0 0 310 22" style="margin:8px 0 10px"><rect x="0" y="5" width="310" height="12" rx="6" fill="var(--g-grid)"/><rect id="hayBar" x="0" y="5" width="${Math.min(310,d/30*310)}" height="12" rx="6" fill="${col}"/>
      <line x1="${4/30*310}" x2="${4/30*310}" y1="1" y2="21" stroke="var(--c-red)"/><line x1="${8/30*310}" x2="${8/30*310}" y1="1" y2="21" stroke="var(--c-amber)"/></svg>
    <div class="sec"><svg viewBox="0 0 310 112">${axisY(30,300,[40,45,50],40,50,10,96,v=>v+'кг')}<path d="${pathOf(pts)} L300 96 L30 96Z" fill="var(--c-green)" opacity=".14"/><path d="${pathOf(pts)}" fill="none" stroke="var(--c-green)" stroke-width="2"/>
      <circle cx="300" cy="${Y(48.6)}" r="4" fill="var(--c-green)"/><text x="296" y="${Y(48.6)-8}" text-anchor="end" style="fill:var(--g-ink)">48.6 кг</text><text x="30" y="108">12 долоо хоногийн өмнө</text><text x="300" y="108" text-anchor="end">одоо</text></svg><div class="lg2"><span><i class="ln" style="background:var(--c-green)"></i>Хонины дундаж жин, 12 долоо хоног</span></div></div></div>`; }
LG.feed=`<span><i style="background:var(--c-green)"></i>Хангалттай</span><span><i style="background:var(--c-amber)"></i>Захиалах цаг болсон</span><span><i style="background:var(--c-red)"></i>Яаралтай</span>`;

/* cameras */
function camScene(i,wolf){ const hills=['M0 70 Q30 52 60 62 T120 58 L120 90 L0 90Z','M0 64 Q40 48 80 60 T120 54 L120 90 L0 90Z','M0 68 Q28 58 56 64 T120 60 L120 90 L0 90Z'][i];
  return `<svg viewBox="0 0 120 90" preserveAspectRatio="xMidYMid slice"><rect width="120" height="90" fill="#1A2420"/><path d="${hills}" fill="#2B3A33"/>
    ${i===0?'<rect x="20" y="52" width="60" height="22" fill="none" stroke="#56685F"/><rect x="20" y="48" width="60" height="5" fill="#3E4E46"/>':''}
    ${[0,1,2].map(k=>`<ellipse cx="${30+k*22+i*6}" cy="${72-k%2*3}" rx="6" ry="3.5" fill="#9FB3A8" opacity=".75"/>`).join('')}
    ${wolf?`<g><path d="M70 60 l14 0 4 -4 3 4 -2 3 -3 0 0 6 -2 0 0 -5 -10 0 0 5 -2 0 0 -5 -3 2z" fill="#C9D6CF"/><rect x="64" y="50" width="32" height="24" fill="none" stroke="#E5483B" stroke-width="1.6"/><rect x="64" y="42" width="32" height="8" fill="#E5483B"/><text x="66" y="48.5" style="font:600 6.5px var(--mono);fill:#fff">ЧОНО 94%</text></g>`:''}
    <rect class="scan" width="120" height="6" fill="rgba(255,255,255,.05)"/></svg>`; }
function vizCamera(){ const w=ST.wolf;
  return `<div style="width:100%"><div class="cams">${['Хашаа','Баруун тал','Худаг'].map((n,i)=>`<div class="cam">${camScene(i,w&&i===1)}<em>REC</em><span>КАМ ${i+1}, ${n}</span></div>`).join('')}</div>
    <div class="camlist"><div>${w?`<span class="alarm">${hhmm(ST.since.camera||new Date())} Камер 2: чоно илэрлээ, хоньдоос ≈ 120 м</span>`:'Сүүлийн 24 цагт чоно, хүн илрээгүй'}</div><div>Төллөх шинжтэй: <b>1 хонь</b>, Камер 1</div><div>Бичлэг: <b>7 хоног</b> хадгална</div></div></div>`; }
LG.camera='';

function vizDrone(){ return `<div class="offbox"><svg width="70" height="46" viewBox="0 0 70 46" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 3"><rect x="26" y="18" width="18" height="10" rx="2"/><path d="M26 20 12 10M44 20l14-10M26 26 12 36M44 26l14 10"/><ellipse cx="10" cy="9" rx="9" ry="2.5"/><ellipse cx="60" cy="9" rx="9" ry="2.5"/><ellipse cx="10" cy="37" rx="9" ry="2.5"/><ellipse cx="60" cy="37" rx="9" ry="2.5"/></svg>
  Бэлчээр, сүргийг агаараас шалгаж, төөрсөн малыг хайна<button data-act="drone">Идэвхжүүлэх</button></div>`; }
LG.drone='';
ggrid.innerHTML=BENTO.map(([id,cls])=>{ const m=MODULES.find(x=>x.id===id);
  return `<article class="pnl gcard ${m.status} ${cls}" data-id="${id}" tabindex="0" role="button"><span class="stat" id="st-${id}" aria-hidden="true"></span><div class="art" id="viz-${id}"></div><div class="cap"><h3>${m.name}</h3><p class="line" id="ln-${id}"></p></div><span class="tip2" id="tip-${id}"></span></article>`; }).join('');
const STAT_SVG={ok:'<svg viewBox="0 0 30 30"><circle cx="15" cy="15" r="12" fill="none" stroke="var(--c-green)" stroke-width="2"/><path d="M10 15.5l3.4 3.3L20.5 11.5" fill="none" stroke="var(--c-green)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  warn:'<svg viewBox="0 0 30 30"><path d="M15 3 28 26H2z" fill="var(--c-amber)"/><path d="M15 11v7M15 21.5v.5" stroke="var(--g-panel)" stroke-width="2.6" stroke-linecap="round"/></svg>',
  alarm:'<svg viewBox="0 0 30 30"><circle cx="15" cy="15" r="13" fill="var(--c-red)"/><path d="M15 8v9M15 21v.5" stroke="#FFF7F5" stroke-width="2.8" stroke-linecap="round"/></svg>',
  off:'<svg viewBox="0 0 30 30"><circle cx="15" cy="15" r="12" fill="none" stroke="var(--g-ink2)" stroke-width="2" stroke-dasharray="3 3"/><path d="M10 15h10" stroke="var(--g-ink2)" stroke-width="2.4" stroke-linecap="round"/></svg>'};
const GATES=[{n:'Гол',full:'Гол хаалга'},{n:'Хашаа',full:'Хашааны хаалга',open:false,since:'18:40-с түгжээтэй'},{n:'Хойд',full:'Хойд хаалга',open:true,since:'08:10-с нээлттэй, бэлчээр рүү гарц'},
  {n:'Худаг',full:'Худгийн хаалга',open:false,since:'12:20-с хаалттай'},{n:'Зүүн',full:'Зүүн хаалга',open:false,since:'Өчигдрөөс хаалттай'}];
const closedCount=()=>GATES.filter((g,i)=>!gateOpen(i)).length;
const GSEG_LOCK='<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.5" rx="1.3" fill="currentColor"/><path d="M5.3 7V5.3a2.7 2.7 0 0 1 5.4 0V7" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
const GSEG_OPEN='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6h10M10 3.5l2.5 2.5L10 8.5M13.5 10h-10M6 7.5 3.5 10 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const gateOpen=i=>HL_BOOT?!!(GATES[i]&&GATES[i].open):i===0?gateState.open:GATES[i].open; // platform: the gate sensors, not the 3D animation
const gateBadge=o=>o?'<circle r="8" fill="var(--c-blue)"/><path d="M-4.5-1.5h9M1.5-4.5l3 3-3 3M4.5 1.5h-9M-1.5 4.5l-3-3 3-3" fill="none" stroke="var(--g-panel)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" transform="scale(.8)"/>'
  :'<circle r="8" fill="var(--g-ink2)"/><rect x="-3.6" y="-1" width="7.2" height="5.4" rx="1" fill="var(--g-panel)"/><path d="M-2.3-1v-2a2.3 2.3 0 0 1 4.6 0v2" fill="none" stroke="var(--g-panel)" stroke-width="1.4"/>';
const gateTip=i=>i===0?`Гол хаалга: ${gateState.open?'нээлттэй':'хаалттай'}. Өнөөдөр ↓146 орж, ↑151 гарсан`:`${GATES[i].full}: ${GATES[i].open?'нээлттэй':'хаалттай'}, ${GATES[i].since}`;
const gateLine=()=>{ const op=GATES.filter((g,i)=>gateOpen(i)); return op.length===0?'Бүх хаалга хаалттай':op.length<=2?op.map(g=>g.full).join(', ')+' нээлттэй':`${op.length} хаалга нээлттэй`; };
const LINE={water:m=>{ const h=waterHours(); return m.status==='alarm'?`${fmtDur(h)} хүрэх ус үлдлээ`:m.status==='warn'?`${untilTx(h)} гэхэд дуусна`:`${fmtDur(h)} хүрнэ`; },
  fence:m=>m.status==='alarm'?'Урд хашаа тасарсан':'Бүх хэсэгт гүйдэл байна',
  gate:()=>gateLine(),
  camera:m=>m.status==='alarm'?'Камер 2: чоно илэрлээ':'6 камер бичиж байна',
  gps:()=>'20 хүзүүвч бүгд хилийн дотор',
  registry:()=>'Энэ сард +12 бүртгэл',
  env:()=>'Гадна −6°, чийгшил 68%',
  feed:m=>m.status==='ok'?'Хангалттай':m.status==='alarm'?'Яаралтай захиалах':'Захиалах цаг болсон',
  drone:m=>m.status==='off'?'Идэвхжүүлээгүй':'Бааз дээр, нислэгт бэлэн'};
const SP_ICON=['<path d="M5 13.5a3 3 0 0 1 2.2-5 3.6 3.6 0 0 1 6.3-.4 3 3 0 0 1 2.6 5.2 3 3 0 0 1-2.8 1.9H8a3 3 0 0 1-3-1.7z"/><circle cx="18.6" cy="10.6" r="2"/><path d="M8.5 15.5v4M13.5 15.5v4"/>',
  '<path d="M4 12.5h10.5l2.2-3.2 2.3 1-1.2 4.2h-1.3L15 16.5H5.5z"/><path d="M17 9.5c-.3-2.3.8-3.8 2.6-4.3M18.4 9.9c1-1.6 2.2-2.2 3.3-2.1"/><path d="M6.5 16.5v3M13 16.5v3"/>',
  '<rect x="3.5" y="9" width="12.5" height="7" rx="2.2"/><path d="M16 10.2h3.2l1.3 3-2 1.3H16"/><path d="M17.3 10.2l-1-2.2M19.4 10.2l1-2.2"/><path d="M6 16v3.5M13.5 16v3.5"/>',
  '<path d="M4.5 12.5c2.3-2.3 6.5-2.3 9.3-1.2l3-4.3 2.3 1.2-1 4.2-2 1v2.3l-2 2H7.2l-2.7-2.1z"/><path d="M7.5 15.6v3.9M13.2 16.6v2.9"/>'];
const ART={
  water:m=>{ const col=m.status==='alarm'?'var(--c-red)':m.status==='warn'?'var(--c-amber)':'var(--c-water)';
    return `<svg viewBox="0 0 120 172" style="width:min(190px,70%);height:auto" role="img" aria-label="Түвшин ${m.info.pct}%"><defs><clipPath id="tankClip"><rect x="10" y="12" width="100" height="148" rx="14"/></clipPath></defs>
      <rect x="10" y="12" width="100" height="148" rx="14" fill="color-mix(in srgb,var(--g-ink) 6%,transparent)" stroke="${col}" stroke-width="2.4"/>
      <g clip-path="url(#tankClip)"><path id="wv1" fill="${col}" opacity=".35"/><path id="wv2" fill="${col}" opacity=".85"/></g>
      <rect x="44" y="4" width="32" height="9" rx="2" fill="var(--g-ink2)"/>
      <text id="wvPct" x="60" y="94" text-anchor="middle" style="font:800 30px var(--mono);fill:var(--g-ink)">${m.info.pct}%</text></svg>`; },
  fence:m=>{ const f=m.status==='alarm';
    return `<div class="fence-art"><div><span class="big2" style="font-size:clamp(84px,9vw,128px)">${f?'0':'8.2'}</span><span class="unit">кВ</span></div>
      <svg class="pulse" viewBox="0 0 300 34" aria-hidden="true"><path d="M0 17h300" stroke="color-mix(in srgb,var(--g-ink) 14%,transparent)" stroke-width="2"/>
      ${f?`<path d="M0 17h130M170 17h130" stroke="var(--c-red)" stroke-width="2.5" opacity=".7"/><path d="M142 8l16 18M158 8l-16 18" stroke="var(--c-red)" stroke-width="3" stroke-linecap="round"/>`
        :`<path class="run" d="M0 17h40l8-12 10 24 8-12h234" fill="none" stroke="var(--c-amber)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`}</svg></div>`; },
  gate:()=>{ const n=GATES.length, c=closedCount();
    return `<div style="width:100%;text-align:center"><span class="big2" id="gnum" style="font-size:clamp(80px,8.5vw,116px)">${c}/${n}</span><span class="unit">хаалттай</span>
      <div class="gsegs" style="grid-template-columns:repeat(${n},1fr)">${GATES.map((g,i)=>`<button class="gseg ${gateOpen(i)?'open':''}" data-gate="${i}" aria-label="${gateTip(i)}">${gateOpen(i)?GSEG_OPEN:GSEG_LOCK}</button>`).join('')}</div></div>`; },
  camera:m=>`<div class="cams" style="width:100%">${['Хашаа','Баруун тал','Худаг'].map((n,i)=>`<div class="cam">${camScene(i,m.status==='alarm'&&i===1)}<em>REC</em><span>КАМ ${i+1}</span></div>`).join('')}</div>`,
  gps:()=>{ const P=([x,y])=>[10+x/1400*200,6+y/1060*150];
    return `<svg viewBox="0 0 220 165" style="width:min(420px,100%);height:auto" aria-hidden="true"><path d="${pathOf(GPOLY.map(P))}Z" fill="color-mix(in srgb,var(--c-green) 14%,transparent)" stroke="var(--c-ochre)" stroke-width="1.6"/>
      <rect x="${P([1160,875])[0]}" y="${P([1160,875])[1]}" width="19" height="15" fill="none" stroke="var(--g-ink2)" stroke-dasharray="2 2"/>
      <g id="gdots" style="display:none">${GDOTS.map(()=>'<circle r="3.4"/>').join('')}</g>
      <g id="gpins">${['Х','Я','Ү','А'].map((l,i)=>`<g class="gpin" data-h="${i}"><title>${['Хонин','Ямаан','Үхрийн','Адуун'][i]} сүрэг, ${GDOTS.filter(o=>o.h===i).length} хүзүүвч</title><ellipse rx="4.5" ry="1.8" fill="rgba(0,0,0,.28)"/>
        <path d="M0 0C-5.5-8-9-11.5-9-17a9 9 0 0 1 18 0c0 5.5-3.5 9-9 17z" fill="var(--c-green)" stroke="var(--g-panel)" stroke-width="1.3"/><circle cy="-17" r="6.2" fill="var(--g-panel)"/>
        <text y="-14" text-anchor="middle" style="font:800 8.5px 'Golos Text',sans-serif;fill:var(--g-ink)">${l}</text>
        <g transform="translate(8 -25)"><circle r="5" fill="var(--g-ink)"/><text y="2.6" text-anchor="middle" style="font:700 7px 'Golos Text',sans-serif;fill:var(--g-panel)">${GDOTS.filter(o=>o.h===i).length}</text></g></g>`).join('')}</g></svg>`; },
  registry:()=>{ const tot=SPECIES.reduce((s,x)=>s+x[1],0), COL=['#E3D9C0','#D9A23A','#A9714A','#7F93AD']; let a0=-Math.PI/2; const R1=64,R0=44,c=70;
    const arcs=SPECIES.map(([n,v],i)=>{ const a1=a0+v/tot*Math.PI*2-0.03, L=a1-a0>Math.PI?1:0;
      const d=`M${c+R1*Math.cos(a0)} ${c+R1*Math.sin(a0)} A${R1} ${R1} 0 ${L} 1 ${c+R1*Math.cos(a1)} ${c+R1*Math.sin(a1)} L${c+R0*Math.cos(a1)} ${c+R0*Math.sin(a1)} A${R0} ${R0} 0 ${L} 0 ${c+R0*Math.cos(a0)} ${c+R0*Math.sin(a0)}Z`; a0=a1+0.03;
      return `<path d="${d}" fill="${COL[i]}" stroke="var(--g-ink)" stroke-opacity=".25" stroke-width="1"><title>${n}: ${v}</title></path>`; }).join('');
    return `<div class="dwrap"><svg viewBox="0 0 140 140" class="donut2" role="img" aria-label="Нийт ${tot} толгой: ${SPECIES.map(([n,v])=>n+' '+v).join(', ')}">${arcs}<text x="70" y="73" text-anchor="middle" style="font:800 25px 'Golos Text',sans-serif;fill:var(--g-ink)">${tot.toLocaleString('en-US').replace(/,/g,' ')}</text><text x="70" y="91" text-anchor="middle" style="font:500 11.5px var(--mono);fill:var(--g-ink2)">толгой</text></svg>
      <ul class="dleg">${SPECIES.map(([n,v],i)=>`<li><i style="background:${COL[i]}"></i>${n}<b>${v}</b></li>`).join('')}</ul></div>`; },
  env:()=>{ const i=-1, o=-6, X=v=>((v+20)/30*100).toFixed(1);
    return `<div style="width:100%;text-align:center"><span class="big2" style="font-size:clamp(84px,9vw,120px)">−1°</span>
      <div class="scale"><b style="left:${X(o)}%;background:#6AA9FF;box-shadow:0 0 0 2px var(--g-panel)"></b><b style="left:${X(i)}%;background:var(--c-ochre);box-shadow:0 0 0 2px var(--g-panel)"></b></div>
      <div class="scalel"><span>−20°</span><span>0°</span><span>+10°</span></div></div>`; },
  feed:m=>{ const d=ST.hayDays; return `<div style="width:100%;text-align:center"><span class="big2" style="font-size:clamp(84px,9vw,120px)">${d}</span><span class="unit">хоног</span>
      <div class="segs" aria-hidden="true">${Array.from({length:30},(_,k)=>`<i class="${k<d?'on':''}"></i>`).join('')}</div></div>`; },
  drone:m=>m.status!=='off'?`<div class="drone-art"><svg width="110" height="72" viewBox="0 0 70 46" fill="none" stroke="var(--g-ink)" stroke-width="2" aria-hidden="true"><rect x="26" y="18" width="18" height="10" rx="2" fill="var(--g-ink)"/><path d="M26 20 12 10M44 20l14-10M26 26 12 36M44 26l14 10"/><ellipse cx="10" cy="9" rx="9" ry="2.5"/><ellipse cx="60" cy="9" rx="9" ry="2.5"/><ellipse cx="10" cy="37" rx="9" ry="2.5"/><ellipse cx="60" cy="37" rx="9" ry="2.5"/></svg><div class="segs" style="grid-template-columns:repeat(10,1fr);max-width:180px">${Array.from({length:10},(_,k)=>`<i class="${k<9?'on':''}"></i>`).join('')}</div></div>`:`<div class="drone-art"><svg width="96" height="62" viewBox="0 0 70 46" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 3" aria-hidden="true"><rect x="26" y="18" width="18" height="10" rx="2"/><path d="M26 20 12 10M44 20l14-10M26 26 12 36M44 26l14 10"/><ellipse cx="10" cy="9" rx="9" ry="2.5"/><ellipse cx="60" cy="9" rx="9" ry="2.5"/><ellipse cx="10" cy="37" rx="9" ry="2.5"/><ellipse cx="60" cy="37" rx="9" ry="2.5"/></svg><button data-act="drone">Идэвхжүүлэх</button></div>`};
const VIZ={water:vizWater,fence:vizFence,gate:vizGate,registry:vizRegistry,env:vizEnv,gps:vizGPS,feed:vizFeed,camera:vizCamera,drone:vizDrone};

const gsolo=document.getElementById('gsolo'); let soloId='';
function boardLayout(){ const on=BENTO.filter(([id])=>isOn(id)).map(([id])=>id), off=MOD_ORDER.filter(id=>!isOn(id));
  const solo=on.length===1&&hasPage(on[0]); ggrid.hidden=solo; gsolo.hidden=!solo; gridView.classList.toggle('solo',solo);
  if(solo){ if(document.body.classList.contains('grid')&&soloId!==on[0]){ soloId=on[0]; const f=document.getElementById('gsoloF'); f.title=MODULES.find(m=>m.id===soloId).name;
      const sid=soloId; modPage(sid).then(html=>{ if(soloId===sid) f.srcdoc=themeDoc(html,document.documentElement.dataset.theme==='dark'?'dark':'light',sid); }); } return; }
  if(soloId){ soloId=''; document.getElementById('gsoloF').removeAttribute('srcdoc'); }
  let add=ggrid.querySelector('.gadd');
  if(off.length){ if(!add){ add=document.createElement('article'); add.className='gadd'; ggrid.appendChild(add); }
    add.innerHTML=`<h3>Модуль нэмэх</h3><p>Шинэ модулийг дэлгүүрээс сонгоно.</p><button type="button" class="gostore">Дэлгүүр нээх (${off.length})</button><div class="chips">${off.map(id=>`<button type="button" data-on="${id}">+ ${MODULES.find(m=>m.id===id).name}</button>`).join('')}</div>`; }
  else if(add) add.remove();
  const n=on.length+(off.length?1:0), cols=n<=3?n:n===4?2:n<=6?3:4;
  ggrid.classList.toggle('few',!!off.length); ggrid.style.setProperty('--cols',cols); ggrid.style.setProperty('--colsm',Math.min(cols,2)); }
function syncSoloTheme(){ if(!soloId) return; try{ const f=document.getElementById('gsoloF'), d=f.contentDocument, w=f.contentWindow; if(!d||!d.documentElement) return;
  const md=document.documentElement.dataset.theme==='dark'?'dark':'light'; if(d.documentElement.dataset.theme===md) return;
  d.documentElement.setAttribute('data-theme',md); const st=d.getElementById('hl-theme'); if(st) st.textContent=thCSS(md); w.dispatchEvent(new w.Event('hl-theme')); }catch(_){} }
function renderPanels(){
  boardLayout();
  BENTO.forEach(([id,cls])=>{ const m=MODULES.find(x=>x.id===id), el=ggrid.querySelector(`.pnl[data-id="${id}"]`); if(!el) return; el.hidden=!isOn(id);
    el.className=`pnl gcard ${m.status} ${cls}${selected===id?' sel':''}`;
    let ln=LINE[id](m); if(ST.offline&&id!=='drone') ln+=ST.neverSeen?', мэдрэгчгүй':`, ${offAgo()} мин өмнөх`;
    el.setAttribute('aria-label',`${m.name}: ${ln}. ${STATUS_TEXT[m.status]}. Дэлгэрэнгүй, тохиргоо`);
    document.getElementById('st-'+id).innerHTML=STAT_SVG[m.status]||STAT_SVG.ok;
    document.getElementById('viz-'+id).innerHTML=ART[id](m); document.getElementById('ln-'+id).textContent=ln; });
  waterLvl=null; renderKPIs(); }
function renderPanelsOld(){
  PANEL_ORDER.forEach(id=>{ const m=MODULES.find(x=>x.id===id), el=ggrid.querySelector(`.pnl[data-id="${id}"]`);
    const open=OPEN.has(id)||m.status==='alarm'||m.status==='warn';
    el.className=`pnl gcard ${m.status}${selected===id?' sel':''}${open?' open':''}`; const b=el.querySelector('.badge'); b.className='badge '+m.status; b.textContent=BADGE[m.status];
    const sm=document.getElementById('sum-'+id); sm.textContent=SUM[id](m); sm.className='sum '+(m.status==='ok'||m.status==='off'?'':m.status);
    document.getElementById('upd-'+id).textContent=id==='drone'?'':ST.offline?(ST.neverSeen?'Төхөөрөмж холбогдоогүй':`Холболтгүй, сүүлд ${offAgo()} мин өмнө`):'Шинэчлэгдсэн 1 мин өмнө';
    const mb=el.querySelector('.more2'); if(mb) mb.textContent=open?'Графикийг нуух':'Графикийг харах';
    document.getElementById('viz-'+id).innerHTML=VIZ[id](); document.getElementById('lg-'+id).innerHTML=LG[id]||''; });
  waterLvl=null; renderKPIs(); }
function renderKPIs(){ const n={ok:0,warn:0,alarm:0}; MODULES.forEach(m=>{ if(n[m.status]!==undefined) n[m.status]++; }); const act=MODULES.filter(m=>m.status!=='off').length, prob=n.warn+n.alarm;
  const firstBad=MODULES.find(m=>m.status==='alarm')||MODULES.find(m=>m.status==='warn');
  document.getElementById('kpis').innerHTML=`<div class="kpi"><small>Гадна хэм</small><b class="cold">−6°C</b></div><div class="kpi"><small>Хашаанд</small><b>−2°C</b></div>
    <div class="kpi"><small>Модуль хэвийн</small><b class="${prob?'':'good'}">${n.ok} / ${act}</b></div>
    <button class="kpi btn" ${firstBad?`data-go="${firstBad.id}"`:''}><small>Асуудал</small><b class="${n.alarm?'bad':n.warn?'amb':'good'}">${prob?prob+(n.alarm?' аюул':' анхааруулга'):'Байхгүй'}</b></button>
    <div class="kpi"><small>Салхи</small><b>6 м/с</b></div><div class="kpi"><small>Цаг агаар</small><b class="amb">Шуурга маргааш</b></div>`; }
document.getElementById('kpis').addEventListener('click',e=>{ const b=e.target.closest('[data-go]'); if(b) select(b.dataset.go); });

/* chart hover (interactive crosshair) */
function hoverChart(e){ const svg=e.target.closest('svg[data-hover]'); if(!svg) return; const pnl=svg.closest('.pnl'), tip=pnl.querySelector('.tip2');
  const r=svg.getBoundingClientRect(), vb=svg.viewBox.baseVal, x=(e.clientX-r.left)/r.width*vb.width, kind=svg.dataset.hover;
  const pr=pnl.getBoundingClientRect(); let txt='';
  if(kind==='gate'){ const h=clamp(scaleL(x,34,300,6,22),6,22); const c=svg.querySelector('#gcross'); c.setAttribute('x1',x); c.setAttribute('x2',x); c.setAttribute('opacity',1);
    txt=`${String(Math.floor(h)).padStart(2,'0')}:${String(Math.round(h%1*60)).padStart(2,'0')}  ${h<=nowH()?'өнөөдөр '+Math.round(gateCurve(h,0))+', ':''}өчигдөр ${Math.round(gateCurve(h,1))}`; }
  if(kind==='env'){ const h=clamp(scaleL(x,30,300,0,24),0,24); const c=svg.querySelector('#ecross'); c.setAttribute('x1',x); c.setAttribute('x2',x); c.setAttribute('opacity',1);
    txt=`${String(Math.floor(h)).padStart(2,'0')}:00  хашаанд ${tIn(h).toFixed(1)}°, гадна ${tOut(h).toFixed(1)}°`.replace(/-/g,'−'); }
  if(kind==='donut'){ const seg=e.target.closest('.seg'); svg.querySelectorAll('.seg').forEach(s=>s.style.transform=s===seg?'scale(1.06)':'');
    if(seg){ const [n,v]=SPECIES[+seg.dataset.i]; svg.querySelector('#dnum').textContent=v; svg.querySelector('#dlab').textContent=n.toUpperCase(); txt=''; } }
  if(txt){ tip.textContent=txt; tip.style.left=(e.clientX-pr.left)+'px'; tip.style.top=(e.clientY-pr.top)+'px'; tip.style.opacity=1; } }
ggrid.addEventListener('pointermove',hoverChart);
ggrid.addEventListener('pointerdown',hoverChart);
ggrid.addEventListener('pointerleave',()=>{ ggrid.querySelectorAll('.tip2').forEach(t=>t.style.opacity=0); ggrid.querySelectorAll('#gcross,#ecross').forEach(c=>c.setAttribute('opacity',0));
  const d=ggrid.querySelector('#donut'); if(d){ ggrid.querySelectorAll('.seg').forEach(s=>s.style.transform=''); ggrid.querySelector('#dnum').textContent='1 284'; ggrid.querySelector('#dlab').textContent='ТОЛГОЙ'; } },true);
ggrid.addEventListener('pointerout',e=>{ if(!e.relatedTarget||!e.currentTarget.contains(e.relatedTarget)) return; const svg=e.target.closest('svg[data-hover]'); if(svg&&!svg.contains(e.relatedTarget)){ const p=svg.closest('.pnl'); p.querySelector('.tip2').style.opacity=0; svg.querySelectorAll('#gcross,#ecross').forEach(c=>c.setAttribute('opacity',0)); } });

/* per-frame panel animation */
let waterLvl=null;
function updatePanels(t){
  const wm=MODULES.find(x=>x.id==='water'); if(waterLvl===null) waterLvl=ST.waterLevel; waterLvl+=(ST.waterLevel-waterLvl)*0.05;
  const w1=document.getElementById('wv1'), w2=document.getElementById('wv2');
  if(w1&&w2){ const top=160-148*waterLvl; const wave=(ph,amp)=>{ let d=`M10 ${top}`; for(let x=10;x<=110;x+=4) d+=` L${x} ${(top+Math.sin(x/9+ph)*amp).toFixed(2)}`; return d+' L110 170 L10 170Z'; };
    w1.setAttribute('d',wave(t*2.2+1,3)); w2.setAttribute('d',wave(-t*2.8,2.2)); const pt=document.getElementById('wvPct'); if(pt) pt.textContent=Math.round(waterLvl*100)+'%'; }
  const fp=document.getElementById('fpulse'); if(fp){ const segs=ST.fenceFault?2:3, k=(t*0.5)%1, row=Math.floor((t*0.5)%segs); fp.setAttribute('cx',92+k*170*(row===2?0.82:row===1?0.86:0.94)); fp.setAttribute('cy',24+row*30); }
  const gl=document.getElementById('glive'); if(gl){ const k=(t*0.8)%1; gl.setAttribute('r',4+k*10); gl.setAttribute('opacity',1-k); }
  const gn=document.getElementById('gnum'); if(gn&&gn._o!==gateState.open){ gn._o=gateState.open; gn.textContent=`${closedCount()}/${GATES.length}`; const gl2=document.getElementById('ln-gate'); if(gl2) gl2.textContent=gateLine();
    const sg=ggrid.querySelector('.gseg[data-gate="0"]'); if(sg){ sg.classList.toggle('open',gateState.open); sg.innerHTML=gateState.open?GSEG_OPEN:GSEG_LOCK; sg.setAttribute('aria-label',gateTip(0)); } }
  if(false){ const gs=document.getElementById('gstate'); if(gs) gs.textContent=gateState.open?'Нээлттэй':'Хаалттай'; }
  const gd=document.getElementById('gdots'); if(gd){ let inC=0; [...gd.children].forEach((c,i)=>{ const o=GDOTS[i]; const md=new Date(), day=dayF(md.getHours()*60+md.getMinutes()); const camp=[1228,928], graze=[[520,360],[380,780],[1120,330],[760,210],[330,520]][o.h];
      const f=o.h>=2?1:day; const cx=camp[0]+(graze[0]-camp[0])*f+Math.cos(o.a+t*0.3)*90*o.r*(0.3+f), cy=camp[1]+(graze[1]-camp[1])*f+Math.sin(o.a+t*0.25)*70*o.r*(0.3+f);
      if(f<0.2) inC++; c.setAttribute('cx',(10+cx/1400*200).toFixed(1)); c.setAttribute('cy',(6+cy/1060*150).toFixed(1)); });
    const a=document.getElementById('gpsIn'), b=document.getElementById('gpsCamp'); if(a){ a.textContent=20-inC; b.textContent=inC; }
    const pins=document.getElementById('gpins'); if(pins){ const acc=[[0,0,0],[0,0,0],[0,0,0],[0,0,0],[0,0,0]];
      [...gd.children].forEach((c,i)=>{ const h=GDOTS[i].h; acc[h][0]+=+c.getAttribute('cx'); acc[h][1]+=+c.getAttribute('cy'); acc[h][2]++; });
      const pts=acc.map(v=>[v[0]/v[2],v[1]/v[2]]);
      pts.forEach((p,h)=>{ let guard=0; while(guard++<6&&pts.some((q,k)=>k<h&&Math.hypot(p[0]-q[0],p[1]-q[1])<19)) p[0]-=19; });
      [...pins.children].forEach((g,h)=>g.setAttribute('transform',`translate(${pts[h][0].toFixed(1)} ${pts[h][1].toFixed(1)})`)); } }
  ggrid.querySelectorAll('.scan').forEach((s,i)=>s.setAttribute('y',((t*18+i*30)%96)-6));
  const gc=document.getElementById('gclock'); if(gc){ const d=new Date(); gc.textContent=hhmm(d); document.getElementById('gdate').textContent=d.toLocaleDateString('mn-MN',{weekday:'long',month:'long',day:'numeric'}); }
}
function dayF(t){ const m=((t%1440)+1440)%1440; if(m<450||m>1170) return 0; if(m<600) return (m-450)/150; if(m>1020) return 1-(m-1020)/150; return 1; }
let mode='main', modeTimer;
function setMode(m){ if(m===mode && !modeTimer) return; deselect(); clearTimeout(modeTimer);
  stage.classList.add('fade'); document.body.classList.toggle('grid', m==='grid');
  modeTimer=setTimeout(()=>{ mode=m; modeTimer=null; if(m==='grid'){ gridView.scrollTop=0; renderPanels(); gridEnter(); } else mainEnter(); stage.classList.remove('fade'); }, REDUCED?0:220); }
document.getElementById('toGrid').addEventListener('click',()=>setMode('grid'));
document.getElementById('toMain').addEventListener('click',()=>setMode('main'));

const galertsEl=document.getElementById('galerts');
function alertHTML(list){ return list.map(({m,a})=>`<button class="al ${m.status}${ST.ack[m.id]?' acked':''}" data-id="${m.id}"><span class="ic" aria-hidden="true">!</span><span class="tx"><b>${a.title}</b><small>${a.sub}, ${a.time}${ST.ack[m.id]?', хүлээн авсан':''}</small>${NEXT[m.id]?`<em>Дараагийн алхам: ${NEXT[m.id][0].l}</em>`:''}</span><span class="go">Нээх ›</span></button>`).join(''); }
function refresh(){
  evalAll();
  const list=activeAlerts(), n={ok:0,warn:0,alarm:0}; MODULES.forEach(m=>{ if(n[m.status]!==undefined) n[m.status]++; });
  // summary
  if(ST.offline) countsEl.innerHTML=`<span class="count">${ST.neverSeen?'Төхөөрөмж холбогдоогүй':`Холболтгүй, төлөв ${offAgo()} мин хуучин`}</span>`;
  else if(!n.alarm && !n.warn) countsEl.innerHTML=`<span class="count allok">${CHECK_SVG}Бүгд хэвийн</span>`;
  else { const firstA=list.find(x=>x.m.status==='alarm'), firstW=list.find(x=>x.m.status==='warn');
    countsEl.innerHTML=(n.alarm?`<button class="count alarm" data-go="${firstA.m.id}"><i style="background:var(--alarm)"></i>${n.alarm} аюул</button>`:'')+
      (n.warn?`<button class="count warn" data-go="${firstW.m.id}"><i style="background:var(--warn)"></i>${n.warn} анхааруулга</button>`:'')+
      `<span class="count"><i style="background:var(--ok)"></i>${n.ok} хэвийн</span>`; }
  const okBanner=`<div class="allok-banner">${CHECK_SVG}Бүгд хэвийн байна</div>`;
  alertsEl.innerHTML=alertHTML(list);
  galertsEl.innerHTML=list.length?'':okBanner; /* grid view: no alert banner on top; the problem card itself is highlighted */
  galertsEl.hidden=!!list.length;
  const ma=document.getElementById('malerts'); if(ma) ma.innerHTML=list.length?alertHTML(list):okBanner;
  // labels, list rows, cards, halos
  MODULES.forEach(m=>{ const t=tiles[m.id], o=ORDER[m.status];
    const b=t.label; b.className='tag '+m.status+(selected===m.id?' sel':'')+(ST.ack[m.id]?' acked':'');
    b.querySelector('.dot').style.background=STATUS_DOT[m.status]; b.querySelector('.m').textContent=m.metric;
    b.setAttribute('aria-label',`${m.name}: ${m.metric}, ${STATUS_TEXT[m.status]}`);
    const r=mlist.querySelector(`.mrows [data-id="${m.id}"]`); if(r){ r.className=m.status; r.style.order=o; r.querySelector('.dot').style.background=STATUS_DOT[m.status]; r.querySelector('.m').textContent=m.metric; }
    t.halo.material.color.copy(m.status==='alarm'?GLOW_RED:GLOW_AMBER);
  });
  renderPanels();
  document.body.classList.toggle('alarming', MODULES.some(m=>m.status==='alarm'&&!ST.ack[m.id]));
  document.body.classList.toggle('hasissue', MODULES.some(m=>m.status==='alarm'||m.status==='warn'));
  document.title=(n.alarm+n.warn?`(${n.alarm+n.warn}) `:'')+'HerdLink — Хяналтын самбар';
  if(selected) renderPanel(selected);
  syncDemo();
  // a new alarm takes the user straight to its detail
  renderNext(); renderNet();
}
const MOD_PLAN={water:['₮19,000','Түвшний мэдрэгч, насосны удирдлага'],fence:['₮25,000','Энергизатор, хүчдэлийн мэдрэгч'],gate:['₮15,000','Хаалганы мотор, нээлт хаалтын мэдрэгч'],
  camera:['₮35,000','IP камер'],env:['₮19,000','Хэм, чийг, хийн мэдрэгч'],feed:['₮15,000','Жингийн тавцан, агуулахын мэдрэгч'],drone:['₮29,000','Дрон ба буух талбай'],gps:['₮29,000','GPS хүзүүвч']};
function modEl(id){ const el=document.querySelector(mode==='grid'?`.pnl[data-id="${id}"]`:`.tag[data-id="${id}"]`); return el&&el.getBoundingClientRect().width?el:null; }
function activateModule(id){ const m=MODULES.find(x=>x.id===id); if(!m||isOn(id)) return;
  if(ROLE!=='owner'){ showToast('Модулийг зөвхөн эзэн идэвхжүүлнэ'); return; }
  const p=MOD_PLAN[id]||['—','—'];
  confirmBox({title:`${m.name} модулийг идэвхжүүлэх үү?`,lead:'Идэвхжүүлсний дараа модулийн хуудас нээгдэж, Самбарт нэмэгдэнэ.',
    rows:[['Сарын төлбөр',`${p[0]} (жишээ үнэ), дараагийн нэхэмжлэлд нэмэгдэнэ`],['Шаардлагатай',`${p[1]}, тусдаа худалдаж авна`],['Буцаах','Дараа сараас цуцалж болно']],ok:'Идэвхжүүлэх',
    run:()=>{ if(!settingsEl.hidden) closeSettings(); if(!profileEl.hidden) closeProfile(); moduleOn(id); showToast(`${m.name} модуль идэвхжлээ`); setTimeout(()=>goModule(id,modEl(id)),REDUCED?0:750); }}); }
function moduleOn(id){ if(isOn(id)) return; ST.on[id]=true; if(id==='drone') ST.droneOn=true;
  const t=tiles[id]; if(t){ t.group.children[0].material=GRASS_M; t.group.children[1].material=SOIL_M; t.mats=null; t.paintKey=''; _matUse=null; } refresh(); }
function activateDrone(){ activateModule('drone'); }
function activateDroneOld(){ if(ROLE!=='owner') return; confirmBox({title:'Дрон модулийг идэвхжүүлэх үү?',lead:'Бэлчээр, сүргийг агаараас шалгана.',
  rows:[['Сарын төлбөр','₮29,000 (жишээ үнэ), дараагийн нэхэмжлэлд нэмэгдэнэ'],['Шаардлагатай','Дрон ба буух талбай тусдаа худалдаж авна'],['Эхлэх','Төхөөрөмж холбосны дараа'],['Буцаах','Дараа сараас цуцалж болно']],ok:'Идэвхжүүлэх',run:()=>{ droneOn(); showToast('Дрон модуль идэвхжлээ'); }}); }
function droneOn(){ moduleOn('drone'); }
addEventListener('message',e=>{ if(e.data==='hl:drone-on') droneOn(); });
function renderNext(){ const el=document.getElementById('nextCard'); const list=activeAlerts();
  if(ST.offline){ el.hidden=false; el.className='nextcard off'; el.innerHTML=ST.neverSeen?`<small>Дараагийн алхам</small><b>Төхөөрөмж холбох</b><span>Хот айлын gateway-г Тохиргоо → Төхөөрөмж хэсгээс холбоно уу. Холбосны дараа мэдрэгчийн утга энд гарна.</span>`:`<small>Дараагийн алхам</small><b>Холболтыг шалгах</b><span>Starlink-ийн тэжээл, антенн дээрх цасыг шалгана уу. Өгөгдөл ${offAgo()} минутын өмнөх.</span>`; return; }
  el.hidden=true; } // no standing "next step" card; only the offline notice above is shown
document.getElementById('nextCard').addEventListener('click',e=>{ const b=e.target.closest('[data-go]'); if(b) select(b.dataset.go); });
function renderNet(){ const nb=document.getElementById('netbar'); document.body.classList.toggle('offline',!!ST.offline); nb.hidden=!ST.offline;
  if(ST.offline&&ST.neverSeen){ nb.innerHTML='<b>Төхөөрөмж холбогдоогүй.</b> Ус, хашаа, өвсний мэдрэгчийн утга gateway холбосны дараа гарна. Gateway-г Тохиргоо → Төхөөрөмж хэсгээс холбоно уу.'; }
  else if(ST.offline){ const t=new Date(ST.offSince); nb.innerHTML=`<b>Starlink холболт тасарсан.</b> Сүүлд ${hhmm(t)}-д шинэчлэгдсэн, ${offAgo()} минутын өмнөх өгөгдөл харагдаж байна.`; } }
setInterval(()=>{ if(ST.offline){ renderNet(); renderNext(); } },30000);
/* search: the most common task gets one field */
const ANIMALS=[{n:'Цагаан эм хонь',sp:'Хонь',id:'2384',rfid:'496 0001 2384',h:'Хонин сүрэг'},{n:'Халтар ухна',sp:'Ямаа',id:'1187',rfid:'496 0001 1187',h:'Ямаан сүрэг'},
  {n:'Хүрэн үнээ',sp:'Үхэр',id:'0312',rfid:'496 0002 0312',h:'Үхрийн сүрэг'},{n:'Хээр азарга',sp:'Адуу',id:'0045',rfid:'496 0003 0045',h:'Адуун сүрэг'},
  {n:'Бор хурга',sp:'Хонь',id:'2391',rfid:'496 0001 2391',h:'Хонин сүрэг'},{n:'Улаан ишиг',sp:'Ямаа',id:'1203',rfid:'496 0001 1203',h:'Ямаан сүрэг'},
  {n:'Цоохор бяруу',sp:'Үхэр',id:'0330',rfid:'496 0002 0330',h:'Үхрийн сүрэг'},{n:'Шарга гүү',sp:'Адуу',id:'0051',rfid:'496 0003 0051',h:'Адуун сүрэг'}];
const sq=document.getElementById('sq'), sres=document.getElementById('sres');
sq.addEventListener('input',()=>{ const q=sq.value.trim().toLowerCase().replace(/\s+/g,''); if(!q){ sres.hidden=true; return; }
  const hits=ANIMALS.filter(a=>(a.n+a.sp+a.h).toLowerCase().replace(/\s+/g,'').includes(q)||a.rfid.replace(/\s/g,'').includes(q)).slice(0,6);
  sres.innerHTML=hits.length?hits.map(a=>`<button data-a="${a.id}"><span><b>${a.n}</b><small>${a.sp}, ${a.h}</small></span><span class="tagno">${a.rfid}</span></button>`).join('')
    :'<p>Олдсонгүй. RFID-ийн сүүлийн 4 оронг эсвэл малын нэрийг оруулж үзнэ үү.</p>'; sres.hidden=false; });
sres.addEventListener('click',e=>{ const b=e.target.closest('[data-a]'); if(!b) return; const a=ANIMALS.find(x=>x.id===b.dataset.a); sres.hidden=true; sq.value=''; showToast(`${a.n} (${a.id}): малын бүртгэл нээгдэнэ`); });
document.getElementById('qrBtn').addEventListener('click',()=>showToast('Камер нээгдэж QR шошго уншуулна'));
document.addEventListener('click',e=>{ if(!e.target.closest('.srch')) sres.hidden=true; if(!e.target.closest('.uwrap')){ umenu.hidden=true; ubtn.setAttribute('aria-expanded','false'); } });
/* user menu and roles */
const ubtn=document.getElementById('ubtn'), umenu=document.getElementById('umenu');
ubtn.addEventListener('click',e=>{ e.stopPropagation(); umenu.hidden=!umenu.hidden; ubtn.setAttribute('aria-expanded',String(!umenu.hidden)); });
umenu.addEventListener('click',e=>{ const r=e.target.closest('[data-role]'), o=e.target.closest('[data-open]');
  if(r){ setRole(r.dataset.role); } if(o){ umenu.hidden=true; openSettings(o.dataset.open); } });
function setRole(r){ ROLE=r; umenu.querySelectorAll('[data-role]').forEach(b=>b.setAttribute('aria-checked',String(b.dataset.role===r)));
  const own=r==='owner'; ubtn.textContent=own?'Д':'Б'; document.getElementById('uName').textContent=own?'Дорж':'Бат'; document.getElementById('uRole').textContent=own?'Эзэн, бүх эрхтэй':'Туслах малчин, зөвхөн харах';
  document.getElementById('rolePill').hidden=own; document.getElementById('setRole').textContent=own?'Эзэн':'Зөвхөн харах'; refresh(); if(!settingsEl.hidden) renderSettings();
  showToast(own?'Эзний эрхээр харж байна':'Туслах малчны эрхээр харж байна: удирдах товчнууд хаагдсан'); }
/* settings pages */
const settingsEl=document.getElementById('settings'), snav=document.getElementById('snav'), smain=document.getElementById('smain');
const THDEF=[['wWarn','Усны сав, анхааруулах',15,60,'%',v=>`${v}%-иас доош (≈ ${(v/100*20).toFixed(0)} м³, ${fmtDur(v/100*20/USE_PER_H)} ус) ороход`],['wAlarm','Усны сав, аюул',5,30,'%',v=>`${v}%-иас доош (${fmtDur(v/100*20/USE_PER_H)} ус) ороход`],
  ['hWarn','Өвс, анхааруулах',4,20,' хоног',v=>`${v} хоногийн нөөц үлдэхэд`],['hAlarm','Өвс, аюул',1,10,' хоног',v=>`${v} хоногийн нөөц үлдэхэд`],['fMin','Хашааны доод хүчдэл',2,7,' кВ',()=>'Үүнээс доош бол мал цохилт мэдрэхгүй гэж үзнэ'],['tMin','Хашаан доторх хэм, аюул',-25,0,'°C',v=>`${String(v).replace('-','−')}°C-аас хүйтрэхэд`]];
const SETS=[['notif','Мэдэгдэл'],['users','Хэрэглэгч ба эрх'],['camps','Бууц'],['devices','Төхөөрөмж'],['thresh','Дохиоллын босго'],['plan','Багц ба төлбөр'],['display','Харагдац'],['security','Аюулгүй байдал'],['contacts','Яаралтай холбоо']];
let setCur='notif', setBack=null;

/* ---------- module pages: page-to-page transition from the tapped card ---------- */
const MOD_ORDER=['water','fence','gate','camera','env','feed','drone','registry','gps'];
const ART2MOD={V79RLJHAtBpNt34TRG1k3D:'water',BgYwndvsxdRh1upUknJo43:'fence',Rjdbcg267yso4RWokwb72R:'gate',CTtpS3hQnL8VZ7q23NTdKK:'registry',PtU35yaBH35bd2hvJMyobn:'gps','6zb9kYochJ3zkAamCC2r6d':'gps'};
const modwrap=document.getElementById('modwrap'), modcard=document.getElementById('modcard'), modload=document.getElementById('modload');
let modframe=document.getElementById('modframe');
let modOpen=null, modFrom=null, modBackFocus=null, ghost=null;
/* module pages are separate files (public/mod/<id>.html), fetched with their farm data when first opened (src/boot.ts) */
const MOD_PAGES=['water','fence','gate','registry','gps','camera','env','feed','drone'];
const hasPage=id=>MOD_PAGES.includes(id);
const modPage=id=>window.HL_MOD?window.HL_MOD(id):fetch('/mod/'+id+'.html').then(r=>r.text());
const EASE_MS=REDUCED?0:560;
function openOr(id,fromEl){ if(isMod(id)&&!isOn(id)){ activateModule(id); return; } if(hasPage(id)) goModule(id,fromEl); else select(id); }
function rectOf(el){ if(el&&el.getBoundingClientRect){ const r=el.getBoundingClientRect(); if(r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight) return r; }
  return {left:innerWidth/2-80,top:innerHeight/2-60,width:160,height:120}; }
/* the module page sits right of the rail, so its clip/zoom math is offset by the rail width */
const cssPx=v=>parseFloat(getComputedStyle(document.documentElement).getPropertyValue(v))||0;
const railW=()=>cssPx('--rail-w'), abH=()=>cssPx('--ab-h');
function placeCard(r,radius){ const L=railW(), T=abH(); modcard.style.clipPath=`inset(${Math.max(0,r.top-T)}px ${Math.max(0,innerWidth-r.left-r.width)}px ${Math.max(0,innerHeight-r.top-r.height)}px ${Math.max(0,r.left-L)}px round ${radius}px)`; }
const fullRect=()=>{ const L=railW(), T=abH(); return {left:L,top:T,width:innerWidth-L,height:innerHeight-T}; };
function renderModTabs(){ document.getElementById('modtabs').innerHTML=MOD_ORDER.map(id=>{ const m=MODULES.find(x=>x.id===id);
  return `<button data-mod="${id}" aria-current="${id===modOpen}"${m.status==='off'?' class="off" title="Идэвхжүүлээгүй"':''}><i style="background:${STATUS_DOT[m.status]}"></i>${m.name}</button>`; }).join(''); }

/* finished pages are re-skinned to the dashboard's day/night palette when they open */
const TH_DARK=":root[data-theme=\"dark\"],:root[data-theme=\"dark\"][data-pal]{--bg:#0E1726;--surface:#131E30;--surface2:#18243A;--surface3:#1F2C45;--surface-2:#18243A;--ink:#F2F3F5;--ink2:#C3C8D2;--ink3:#A1A7B4;--fg:#F2F3F5;--muted:#A1A7B4;--faint:#868D9C;\n--line:rgba(255,255,255,.09);--line2:rgba(255,255,255,.17);--line-strong:rgba(255,255,255,.18);--pri:#E8ECF1;--on-pri:#0E1726;--pri-soft:rgba(232,236,241,.10);--link:#C9D4FF;--accent:#E8ECF1;--accent-ink:#0E1726;\n--ok:#5CC48A;--warn-ink:#F5C451;--warn-bg:#3B3320;--warn-dot:#F2B544;--warn:#F2B544;--danger-ink:#FF8A7E;--danger-bg:#3E2326;--danger-dot:#FF6B5E;--danger:#FF6B5E;--off:#858E9A;\n--p1:#FF6B5E;--p2:#F08A3A;--p3:#F2B544;--p1-bg:#3E2326;--p2-bg:#3A2717;--p3-bg:#3B3320;\n--map:#101B2C;--map-grid:rgba(255,255,255,.045);--map-land:#152135;--river:#2B3B55;--wire:#8D96A8;--pulse:#9DB7FF;--pulse-glow:rgba(157,183,255,.22);--dead:#333847;\n--stage-top:#101B2C;--stage-bot:#0E1726;--ground:#18243A;--shadow:inset 0 1px 0 rgba(255,255,255,.04),0 12px 30px rgba(0,0,0,.45);\n--f-ui:\"Golos Text\",system-ui,sans-serif;--f-h:\"Golos Text\",system-ui,sans-serif;--font-ui:\"Golos Text\",system-ui,sans-serif;--font-head:\"Golos Text\",system-ui,sans-serif;color-scheme:dark}\nhtml[data-theme=\"dark\"] body{background:#0E1726}", TH_LIGHT=":root[data-theme=\"light\"],:root[data-theme=\"light\"][data-pal]{--bg:#F2EDE5;--surface:#FBF8F3;--surface2:#F5F0E8;--surface3:#E9E1D4;--surface-2:#F5F0E8;--ink:#2A231C;--ink2:#4F4439;--ink3:#6E6152;--fg:#2A231C;--muted:#5B4F43;--faint:#6E6152;\n--line:#E0D6C8;--line2:#CBBDA9;--line-strong:#B9AA96;--pri:#1F5A43;--on-pri:#FBF8F3;--pri-soft:#E3ECE4;--link:#1F5A43;--accent:#1F5A43;--accent-ink:#FBF8F3;\n--ok:#3A6E1F;--warn-ink:#8A4A00;--warn-bg:#FBEFD6;--warn-dot:#C77700;--warn:#B26800;--danger-ink:#A8261B;--danger-bg:#FBE9E5;--danger-dot:#BF3324;--danger:#BF3324;--off:#8A7C6B;\n--p1:#A8261B;--p2:#B4530A;--p3:#8A4A00;--p1-bg:#FBE9E5;--p2-bg:#FDEEDC;--p3-bg:#FBEFD6;\n--map:#F3EEE6;--map-grid:rgba(42,35,28,.05);--map-land:#E9E1D4;--river:#A9C3CC;--wire:#5B4F43;--pulse:#1F5A43;--pulse-glow:rgba(31,90,67,.2);--dead:#C2B4A2;\n--stage-top:#EFE8DD;--stage-bot:#F8F4EE;--ground:#E5DBCC;--shadow:0 1px 2px rgba(42,35,28,.06),0 8px 24px rgba(42,35,28,.07);\n--f-ui:\"Golos Text\",system-ui,sans-serif;--f-h:\"Golos Text\",system-ui,sans-serif;--font-ui:\"Golos Text\",system-ui,sans-serif;--font-head:\"Golos Text\",system-ui,sans-serif;color-scheme:light}\nhtml[data-theme=\"light\"] body{background:#F2EDE5}", TH_COMMON=".hnav,.top .devsw .seg,.sbar2,.selc,.logc{background:var(--surface)!important;border-color:var(--line)!important}\n.trow .gtabs button[aria-pressed=\"true\"]{background:var(--pri)!important;border-color:var(--pri)!important;color:var(--on-pri)!important;box-shadow:none!important}\n.wv svg{stroke:var(--ink2)!important}\n.sbar2 .rng.acc::-webkit-slider-runnable-track{background:linear-gradient(90deg,var(--pri) 0 var(--p,50%),var(--surface3) var(--p,50%) 100%)!important}\n.sbar2 .rng.acc::-webkit-slider-thumb{background:var(--surface)!important;border-color:var(--pri)!important;box-shadow:0 1px 4px rgba(0,0,0,.35)!important}\n.gsq{background:var(--surface3)!important;border-color:var(--line2)!important;color:var(--ink)!important}\n.gsq svg{stroke:var(--ink)!important}\nhtml[data-ui=\"dusk\"] body{background:var(--bg)!important}\nhtml[data-ui=\"dusk\"] #app{background:var(--bg)!important;border-color:var(--line)!important}\nhtml[data-ui=\"dusk\"] .top{background:var(--bg)!important;border-bottom-color:var(--line)!important}\nhtml[data-ui=\"dusk\"] .brand{color:var(--ink)!important}\nhtml[data-ui=\"dusk\"] .stage{background:radial-gradient(ellipse 75% 65% at 50% 52%,var(--surface3) 0%,var(--surface) 58%,var(--bg) 100%)!important}\nhtml[data-ui=\"dusk\"] .zlab{background:var(--surface)!important;border-color:var(--line2)!important;color:var(--ink)!important}\n.sbar2 .btn,html[data-ui=\"dusk\"] .btn{background:var(--surface2)!important;border-color:var(--line2)!important;color:var(--ink)!important}\nhtml[data-ui=\"dusk\"] .btn.primary{background:var(--pri)!important;border-color:var(--pri)!important;color:var(--on-pri)!important}\n.hnav a{color:var(--ink3)!important} .hnav a:hover{color:var(--ink)!important}\n.hnav a.on{background:var(--pri-soft)!important;color:var(--ink)!important;box-shadow:inset 0 0 0 1px var(--line2)!important}";
const thCSS=mode=>`${mode==='dark'?TH_DARK:TH_LIGHT}\n${TH_COMMON}`;
function themeDoc(html,mode,id){
  const ad=(typeof MODADAPT!=='undefined'&&MODADAPT[id])||{css:'',js:''};
  const inj=`<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Golos+Text:wght@400;500;600;700;800&display=swap"><style id="hl-theme">${thCSS(mode)}</style><style id="hl-adapt">${ad.css}</style>${HL_BOOT?'<style id="hl-real">/* real system: no prototype test controls */#sim,.rsim,#testBtn,#test,.sim-card{display:none!important}</style>':''}<script>(function(){var h=document.documentElement;h.setAttribute('data-theme','${mode}');h.removeAttribute('data-pal');})();<\/script><script id="hl-adapt-js">${ad.js.replace(/<\/script/gi,'<\\/script')}<\/script>`;
  html=html.replace(/<html([^>]*)>/i,(m,a)=>`<html${a.replace(/\sdata-theme="[^"]*"/,'')} data-theme="${mode}">`);
  html=html.replace(/<head([^>]*)>/i,(m,a)=>`<head${a}><script>window.HL_STATE=${JSON.stringify({wolf:!!ST.wolf,fence:!!ST.fenceFault,water:ST.waterLevel,hay:ST.hayDays,drone:!!ST.droneOn})};window.HL_DATA=${JSON.stringify((window.HL_MODDATA&&window.HL_MODDATA[id])||null).replace(/</g,'\\u003c')}<\/script>${window.HL_MODDATA&&window.HL_MODDATA[id]?'<script src="/mod/platform.js"><\/script>':''}`);
  const i=html.lastIndexOf('</body>'); return i>0?html.slice(0,i)+inj+html.slice(i):html+inj; }
function loadModule(id,enter){ const m=MODULES.find(x=>x.id===id); document.getElementById('modTitle').textContent=m.name; modframe.title=m.name; renderModTabs();
  modframe.className=enter||''; modload.hidden=false;
  const page=modPage(id);
  setTimeout(()=>page.then(html=>{ if(modOpen===id) freshFrame().srcdoc=themeDoc(html,document.documentElement.dataset.theme==='dark'?'dark':'light',id); }).catch(e=>{ modload.hidden=true; showToast('Модуль нээгдсэнгүй: '+e.message); }), REDUCED?0:60); }
/* navigating an existing iframe adds joint session-history entries, so history.back() would step the frame back
   (blank page) instead of leaving #m-…; a newly inserted iframe's first load replaces its entry instead */
function freshFrame(){ const f=modframe.cloneNode(false); f.removeAttribute('srcdoc'); f.removeAttribute('src'); f.addEventListener('load',onModLoad);
  modframe.replaceWith(f); return modframe=f; }
modframe.addEventListener('load',onModLoad);
function onModLoad(){ if(!modOpen||!modframe.getAttribute('srcdoc')) return; modload.hidden=true;
  requestAnimationFrame(()=>{ modframe.className='ready'; });
  try{ frameEnter(modframe.contentDocument); }catch(_){}
  try{ const d=modframe.contentDocument; d.addEventListener('click',e=>{ const a=e.target.closest&&e.target.closest('a'); if(!a) return; const h=a.getAttribute('href')||'';
      const mm=h.match(/artifact\/([A-Za-z0-9]+)/); if(mm&&ART2MOD[mm[1]]){ e.preventDefault(); e.stopPropagation(); goModule(ART2MOD[mm[1]]); return; }
      if(h==='#'&&/Өнөөдөр/.test(a.textContent)){ e.preventDefault(); backToDash(); return; }
      if(h[0]==='#'){ e.preventDefault(); const t=h.length>1&&d.getElementById(h.slice(1)); if(t) t.scrollIntoView({behavior:'smooth'}); } },true);
    d.addEventListener('keydown',e=>{ if(e.key==='Escape') backToDash(); }); }catch(_){} }
/* routing: #m-water etc. so the browser back gesture returns to the dashboard */
function goModule(id,fromEl){ if(isMod(id)&&!isOn(id)){ activateModule(id); return; } if(modOpen){ switchModule(id); history.replaceState(null,'','#m-'+id); return; } modFrom=fromEl||null; enterModule(id); if(location.hash!=='#m-'+id) location.hash='m-'+id; }
function backToDash(){ if(/^#m-/.test(location.hash)) history.back(); else leaveModule(); }
addEventListener('hashchange',()=>{ const m=location.hash.match(/^#m-([a-z]+)/); if(m&&hasPage(m[1])&&isOn(m[1])){ if(!modOpen) enterModule(m[1]); else if(modOpen!==m[1]) switchModule(m[1]); } else if(modOpen) leaveModule(); });
function enterModule(id){ modOpen=id; modBackFocus=document.activeElement; deselect();
  const from=modFrom, r=rectOf(from), bg=from&&getComputedStyle(from).backgroundColor||getComputedStyle(document.body).backgroundColor;
  modcard.style.transition='none'; placeCard(r,from&&from.classList.contains('pnl')?20:12); modcard.style.opacity='1'; modcard.style.backgroundColor=bg;
  if(ghost) ghost.remove(); ghost=null;
  if(from&&from.classList.contains('pnl')&&!REDUCED){ ghost=from.cloneNode(true); ghost.removeAttribute('id'); ghost.classList.add('modghost'); ghost.style.left=(r.left-railW())+'px'; ghost.style.top=(r.top-abH())+'px'; ghost.style.width=r.width+'px'; ghost.style.height=r.height+'px'; ghost.style.margin='0'; ghost.style.border='0'; ghost.style.boxShadow='none'; ghost.style.animation='none'; modcard.prepend(ghost); }
  document.body.classList.add('pagetrans'); modwrap.classList.add('on'); modwrap.setAttribute('aria-hidden','false');
  void modcard.offsetWidth; modcard.style.transition='';
  requestAnimationFrame(()=>requestAnimationFrame(()=>{ document.body.classList.add('paged'); placeCard(fullRect(),0); modwrap.classList.add('open'); modcard.style.backgroundColor='';
    if(ghost){ const L=railW(), T=abH(); ghost.style.transform=`translate(${L-r.left}px,${T-r.top}px) scale(${(innerWidth-L)/r.width},${(innerHeight-T)/r.height})`; ghost.style.opacity='0'; } }));
  setTimeout(()=>{ if(ghost){ ghost.remove(); ghost=null; } },EASE_MS);
  loadModule(id); setTimeout(()=>{ try{ document.getElementById('modBack').focus({preventScroll:true,focusVisible:false}); }catch(_){ document.getElementById('modBack').focus(); } },EASE_MS); }
function switchModule(id){ if(id===modOpen) return; const dir=MOD_ORDER.indexOf(id)>MOD_ORDER.indexOf(modOpen)?1:-1; modOpen=id;
  modframe.className=dir>0?'out-l':'out-r'; setTimeout(()=>loadModule(id,dir>0?'in-r':'in-l'),REDUCED?0:260); }
function leaveModule(){ if(!modOpen) return; const id=modOpen; modOpen=null;
  let el=modFrom; const live=document.querySelector(mode==='grid'?`.pnl[data-id="${id}"]`:`.tag[data-id="${id}"]`); if(live&&live.getBoundingClientRect().width) el=live;
  modframe.className=''; modwrap.classList.remove('open'); document.body.classList.remove('paged');
  const r=rectOf(el); placeCard(r,el&&el.classList.contains('pnl')?20:12); modcard.style.backgroundColor=el?getComputedStyle(el).backgroundColor:'';
  setTimeout(()=>{ modcard.style.opacity='0'; modwrap.classList.remove('on'); modwrap.setAttribute('aria-hidden','true'); document.body.classList.remove('pagetrans'); if(!modOpen) freshFrame(); },EASE_MS);
  if(modBackFocus&&modBackFocus.focus) modBackFocus.focus(); }
const closeModule=backToDash, openModule=goModule;
document.getElementById('modBack').addEventListener('click',backToDash);
document.getElementById('modtabs').addEventListener('click',e=>{ const b=e.target.closest('[data-mod]'); if(b) goModule(b.dataset.mod); });
addEventListener('resize',()=>{ if(modOpen){ modcard.style.transition='none'; placeCard(fullRect(),0); void modcard.offsetWidth; modcard.style.transition=''; } });
setTimeout(()=>{ const m=location.hash.match(/^#m-([a-z]+)/); if(m&&hasPage(m[1])&&isOn(m[1])) enterModule(m[1]); else if(m) history.replaceState(null,'',location.pathname+location.search); },400);
function openSettings(sec){ setCur=sec||'notif'; setBack=document.activeElement; settingsEl.hidden=false; renderSettings(); snav.querySelector('[aria-current="true"]').focus({focusVisible:false}); }
function closeSettings(){ settingsEl.hidden=true; if(setBack&&setBack.focus) setBack.focus(); }
document.getElementById('setBack').addEventListener('click',closeSettings);
const sw=(on,lbl,dis)=>`<span class="sw"><input type="checkbox" ${on?'checked':''} ${dis?'disabled':''} aria-label="${lbl}"></span>`;
function renderSettings(){ const own=ROLE==='owner', dis=own?'':'disabled';
  snav.innerHTML=SETS.map(([k,n])=>`<button data-sec="${k}" aria-current="${k===setCur}">${n}</button>`).join('');
  const V={
  notif:()=>`<h3>Мэдэгдэл</h3><p class="d">Ямар үйл явдлыг ямар сувгаар авахыг тохируулна. Аюулын дохио шөнийн чимээгүй цагт ч дуугарна.</p>
    <div class="sgroup">${[['Чоно, хүн илрэх','Аюул',[1,1,1]],['Цахилгаан хашаа тасрах','Аюул',[1,1,0]],['Ус дуусах','Аюул',[1,1,0]],['Мал бэлчээрийн хилээс гарах','Аюул',[1,1,0]],['Өвс, тэжээл багасах','Анхааруулга',[1,0,0]],['Цаг агаарын сэрэмжлүүлэг','Анхааруулга',[1,1,0]],['Төхөөрөмжийн батарей, холболт','Мэдээлэл',[1,0,0]]]
      .map(([n,l,c])=>`<div class="srow"><div class="t"><b>${n}</b><small>${l}</small></div><div class="chips3">${['Апп','SMS','Дуудлага'].map((k,i)=>`<label><input type="checkbox" ${c[i]?'checked':''} ${dis}> ${k}</label>`).join('')}</div></div>`).join('')}</div>
    <div class="sgroup"><div class="srow"><div class="t"><b>Шөнийн чимээгүй цаг</b><small>Анхааруулга, мэдээлэл дуугүй ирнэ. Аюул үргэлж дуугарна.</small></div><input type="text" value="22:00 – 06:00" style="width:140px" ${dis} aria-label="Чимээгүй цаг"></div>
      <div class="srow"><div class="t"><b>Хариу өгөөгүй бол дамжуулах</b><small>Аюулыг 10 минутад хэн ч хүлээн авахгүй бол Бат руу дуудлага очно</small></div>${sw(1,'Дамжуулах',!own)}</div></div>`,
  users:()=>`<h3>Хэрэглэгч ба эрх</h3><p class="d">Хүн бүр өөрт хэрэгтэйгээ л харж, хийх эрхтэй.</p>
    <div class="sgroup">${[['Дорж','Та','owner'],['Сараа','Гэр бүл','control'],['Бат','Туслах малчин','view'],['Д.Ганбаатар','Малын эмч','vet']].map(([n,r,v])=>`<div class="srow"><div class="t"><b>${n}</b><small>${r}</small></div>
      <select ${!own||v==='owner'?'disabled':''} aria-label="${n}-ийн эрх"><option ${v==='owner'?'selected':''}>Эзэн, бүх эрх</option><option ${v==='control'?'selected':''}>Харах ба удирдах</option><option ${v==='view'?'selected':''}>Зөвхөн харах</option><option ${v==='vet'?'selected':''}>Бүртгэл, эрүүл мэнд</option></select></div>`).join('')}</div>
    <div class="sgroup"><div class="srow"><div class="t"><b>Эрхийн ялгаа</b><small>Удирдах: насос, гэрэл, хаалга, хашааны энергизатор. Зөвхөн харах: дохиог хүлээн авах, мэдэгдэх. Малын эмч: малын бүртгэл, вакцин, эмчилгээ.</small></div></div>
      <div class="srow"><div class="t"><b>Шинэ хүн урих</b><small>Утасны дугаараар урилга очно</small></div><button class="sbtn pri" data-act="invite" ${dis}>Хүн урих</button></div></div>`,
  camps:()=>`<h3>Бууц</h3><p class="d">Улирал бүрийн бууцад өөрийн хашаа, хаалга, камер бүртгэгдэнэ. Нүүхэд хүзүүвч, дрон шинэ бууцад шилжиж, суурин төхөөрөмж хуучин бууцдаа унтарна.</p>
    <div class="sgroup">${[['Өвөлжөө','Хүрэн толгой, 11-р сарын 1 – 3-р сарын 31',1],['Хаваржаа','Улаан хад, 4-р сарын 1 – 5-р сарын 31',0],['Зуслан','Голын хөвөө, 6-р сарын 1 – 8-р сарын 31',0],['Намаржаа','Шар нуруу, 9-р сарын 1 – 10-р сарын 31',0]]
      .map(([n,d,a])=>`<div class="srow"><div class="t"><b>${n}</b><small>${d}</small></div>${a?'<span class="pill">Одоо энд</span>':`<button class="sbtn" data-move="${n}" ${dis}>Энд нүүх</button>`}</div>`).join('')}</div>`,
  devices:()=>`<h3>Төхөөрөмж</h3><p class="d">Холболт, батерейг нэг дороос харна. Шинэ төхөөрөмжийг QR уншуулж холбоно.</p>
    <div class="sgroup">${[['Starlink','Интернэт','Холбогдсон'],['Нарны цахилгаан ба батерей','64%, цэнэглэж байна','Хэвийн'],['Худгийн насос, түвшний мэдрэгч','Усны сав','Холбогдсон'],['Энергизатор','Цахилгаан хашаа','Холбогдсон'],['RFID уншигч','Гол хаалга','Холбогдсон'],['Камер 1, 2, 3','Хашаа, баруун тал, худаг','Холбогдсон'],['Хэм, чийгийн мэдрэгч','Хашаа','Батарей 18%'],['GPS хүзүүвч, 20','Сүрэг','20 онлайн']]
      .map(([n,d,s])=>`<div class="srow"><div class="t"><b>${n}</b><small>${d}</small></div><span class="pill ${ST.offline?'grey':/Батарей/.test(s)?'warn':''}">${ST.offline?'Тодорхойгүй':s}</span></div>`).join('')}
      <div class="srow"><div class="t"><b>Шинэ төхөөрөмж</b><small>Төхөөрөмжийн QR кодыг уншуулна</small></div><button class="sbtn pri" data-act="pair" ${dis}>QR-ээр холбох</button></div></div>`,
  thresh:()=>`<h3>Дохиоллын босго</h3><p class="d">Хэзээ анхааруулж, хэзээ аюул гэж үзэхийг тохируулна. Өөрчлөлт dashboard дээр шууд тусна.${own?'':' Танд зөвхөн харах эрх байгаа.'}</p>
    <div class="sgroup">${THDEF.map(([k,n,a,b,u,h])=>`<div class="srow"><div class="t"><b>${n}</b><small data-hint="${k}">${h(TH[k])}</small></div><div class="rng"><input type="range" min="${a}" max="${b}" value="${TH[k]}" data-th="${k}" ${dis} aria-label="${n}"><span class="rngv" data-v="${k}">${String(TH[k]).replace('-','−')}${u}</span></div></div>`).join('')}</div>`,
  plan:()=>`<h3>Багц ба төлбөр</h3><p class="d">Үнэ нь жишээ. Төлбөрийг QPay-ээр сар бүр төлнө.</p>
    <div class="sgroup"><div class="srow"><div class="t"><b>Үндсэн: Малын бүртгэл ба AI туслах</b><small>Бүх багцад орно</small></div><span class="pill">Идэвхтэй</span></div>
      ${MOD_ORDER.filter(id=>id!=='registry').map(id=>{ const n=MODULES.find(m=>m.id===id).name, a=isOn(id); return `<div class="srow"><div class="t"><b>${n}</b><small>${a?'Идэвхтэй':(MOD_PLAN[id]||['—'])[0]+' / сар'}</small></div>${a?'<span class="pill">Идэвхтэй</span>':`<button class="sbtn pri" data-act="on:${id}" ${dis}>Идэвхжүүлэх</button>`}</div>`; }).join('')}</div>
    <div class="sgroup"><div class="srow"><div class="t"><b>Дараагийн нэхэмжлэл</b><small>11-р сарын 1, ₮189,000 (жишээ)</small></div><button class="sbtn" data-act="invoice">Нэхэмжлэл харах</button></div></div>`,
  display:()=>`<h3>Харагдац</h3><p class="d">Нарны гэрэлд ч, шөнө ч уншигдахуйц тохируулна.</p>
    <div class="sgroup"><div class="srow"><div class="t"><b>Өнгөний горим</b><small>Цагаар нь өвөлжөөний цагийн дагуу өдөр, шөнөө солино</small></div><select data-disp="phase" aria-label="Өнгөний горим"><option value="auto" ${phaseMode==='auto'?'selected':''}>Цагаар</option><option value="day" ${phaseMode==='day'?'selected':''}>Өдөр</option><option value="night" ${phaseMode==='night'?'selected':''}>Шөнө</option></select></div>
      <div class="srow"><div class="t"><b>Том текст</b><small>Бүх бичгийг 12% томруулна</small></div><span class="sw"><input type="checkbox" data-disp="big" ${document.body.classList.contains('bigtext')?'checked':''} aria-label="Том текст"></span></div>
      <div class="srow"><div class="t"><b>Нарны гэрлийн өндөр контраст</b><small>Саарал туслах бичгийг бараан болгоно</small></div><span class="sw"><input type="checkbox" data-disp="hc" ${document.body.classList.contains('hicontrast')?'checked':''} aria-label="Өндөр контраст"></span></div></div>`,
  security:()=>`<h3>Аюулгүй байдал</h3><p class="d">Төхөөрөмж удирдах эрхтэй тул нэвтрэлтийг хамгаална.</p>
    <div class="sgroup"><div class="srow"><div class="t"><b>Апп нээх PIN код</b><small>4 оронтой</small></div>${sw(1,'PIN код',!own)}</div>
      <div class="srow"><div class="t"><b>Хоёр шаттай баталгаажуулалт</b><small>Шинэ төхөөрөмжөөс нэвтрэхэд SMS код асууна</small></div>${sw(1,'Хоёр шаттай',!own)}</div></div>
    <div class="sgroup">${[['Энэ tablet','Одоо идэвхтэй'],['Бат, утас','2 цагийн өмнө'],['Сараа, утас','Өчигдөр']].map(([n,d],i)=>`<div class="srow"><div class="t"><b>${n}</b><small>${d}</small></div>${i?`<button class="sbtn" data-act="logout" ${dis}>Гаргах</button>`:'<span class="pill">Та</span>'}</div>`).join('')}</div>`,
  contacts:()=>`<h3>Яаралтай холбоо</h3><p class="d">Дохиоллын дараагийн алхамд эдгээр хүмүүс санал болгогдоно.</p>
    <div class="sgroup">${[['Малын эмч Д.Ганбаатар','9911 2233'],['Хөрш, Баяраа','8800 4455'],['Хөрш, Төмөр','9500 6677'],['Сумын Засаг даргын тамгын газар','7034 2211']].map(([n,t])=>`<div class="srow"><div class="t"><b>${n}</b><small>${t}</small></div><button class="sbtn" data-act="call">Залгах</button></div>`).join('')}</div>`};
  smain.innerHTML=`<div>${V[setCur]()}</div>`; }
snav.addEventListener('click',e=>{ const b=e.target.closest('[data-sec]'); if(b){ setCur=b.dataset.sec; renderSettings(); smain.scrollTop=0; snav.querySelector(`[data-sec="${setCur}"]`).focus(); } });
smain.addEventListener('input',e=>{ const r=e.target.closest('[data-th]'); if(!r) return; const k=r.dataset.th; let v=+r.value;
  if(k==='wAlarm'&&v>=TH.wWarn) v=TH.wWarn-1; if(k==='wWarn'&&v<=TH.wAlarm) v=TH.wAlarm+1; if(k==='hAlarm'&&v>=TH.hWarn) v=TH.hWarn-1; if(k==='hWarn'&&v<=TH.hAlarm) v=TH.hAlarm+1;
  TH[k]=v; r.value=v; const def=THDEF.find(x=>x[0]===k); smain.querySelector(`[data-v="${k}"]`).textContent=String(v).replace('-','−')+def[4]; smain.querySelector(`[data-hint="${k}"]`).textContent=def[5](v); refresh(); });
smain.addEventListener('change',e=>{ const d=e.target.closest('[data-disp]'); if(!d) return;
  if(d.dataset.disp==='phase'){ phaseMode=d.value; document.querySelectorAll('.seg button').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.phase===phaseMode))); applyPhase(); }
  if(d.dataset.disp==='big') document.body.classList.toggle('bigtext',d.checked);
  if(d.dataset.disp==='hc') document.body.classList.toggle('hicontrast',d.checked); });
smain.addEventListener('click',e=>{ const mv=e.target.closest('[data-move]'); const a=e.target.closest('[data-act]');
  if(mv){ const to=mv.dataset.move; confirmBox({title:`${to} руу нүүх үү?`,lead:'Идэвхтэй бууц солигдоно.',rows:[['Шилжинэ','GPS хүзүүвч, дрон, AI туслах, малын бүртгэл'],['Унтарна','Өвөлжөөний цахилгаан хашаа, хаалга, камер'],['Анхаар',`${to}ны хашааны 2 шон бүртгэгдээгүй байна`,1],['Буцаах','Хүссэн үедээ буцаж шилжиж болно']],ok:'Нүүх',run:()=>{ document.getElementById('site').textContent=`${to}`; showToast(`${to} идэвхтэй боллоо`); }}); return; }
  if(!a) return; const k=a.dataset.act;
  if(k==='drone') activateDrone(); else if(k.startsWith('on:')) activateModule(k.slice(3)); else showToast({invite:'Урилгын цонх нээгдэнэ',pair:'Камер нээгдэж төхөөрөмжийн QR уншуулна',invoice:'Нэхэмжлэл нээгдэнэ',logout:'Тухайн төхөөрөмжийг гаргалаа',call:'Утсаар залгана'}[k]||''); });
function resolve(id){ if(id==='water') ST.waterLevel=0.92; if(id==='fence') ST.fenceFault=false; if(id==='camera') ST.wolf=false; if(id==='feed') ST.hayDays=18;
  refresh(); showToast('Шийдвэрлэсэн гэж тэмдэглэлээ'); }
const demo=document.getElementById('demo'), demoBtn=document.getElementById('demoBtn');
function syncDemo(){ const q=k=>demo.querySelector(`[data-k="${k}"]`); q('water').checked=ST.waterLevel<0.12; q('wolf').checked=ST.wolf; q('hay').checked=ST.hayDays<4; q('fence').checked=ST.fenceFault; q('net').checked=!!ST.offline; }
demoBtn.addEventListener('click',e=>{ e.stopPropagation(); demo.hidden=!demo.hidden; demoBtn.setAttribute('aria-expanded',String(!demo.hidden)); });
document.addEventListener('click',e=>{ if(!demo.hidden && !e.target.closest('.demo-wrap')){ demo.hidden=true; demoBtn.setAttribute('aria-expanded','false'); } });
demo.addEventListener('change',e=>{ const k=e.target.dataset.k, on=e.target.checked; if(!k) return;
  if(k==='water') ST.waterLevel=on?0.06:0.72; if(k==='wolf') ST.wolf=on; if(k==='hay') ST.hayDays=on?3:18; if(k==='fence') ST.fenceFault=on; if(k==='net'){ ST.offline=on; ST.offSince=on?Date.now()-25*60000:0; } refresh(); });
document.getElementById('demoReset').addEventListener('click',()=>{ clearInterval(pumpT); ST.waterLevel=0.72; ST.wolf=false; ST.hayDays=18; ST.fenceFault=false; ST.offline=false; ST.offSince=0; refresh(); });
function showToast(msg){ toast.textContent=msg; toast.classList.add('show'); clearTimeout(toastT); toastT=setTimeout(()=>toast.classList.remove('show'),2600); }
const toast=document.getElementById('toast'); let toastT;
pAction.addEventListener('click',()=>{ const id=pAction.dataset.id;
  if(pAction.dataset.ack){ ST.ack[id]=true; refresh(); showToast('Хүлээн авлаа. Бусад гишүүдэд мэдэгдлээ'); return; }
  if(isMod(id)&&!isOn(id)){ activateModule(id); return; }
  if(hasPage(id)){ openModule(id,pAction); return; } toast.textContent = id==='drone'?'Дрон модулийг идэвхжүүлэх хүсэлт илгээгдлээ':`${pAction.textContent.replace(' нээх','')} дэлгэрэнгүй хуудас энд нээгдэнэ`;
  toast.classList.add('show'); clearTimeout(toastT); toastT=setTimeout(()=>toast.classList.remove('show'),2600); });
pBody.addEventListener('click',e=>{ const sg=e.target.closest('[data-settings]'); if(sg){ openSettings(sg.dataset.settings); return; }
  const st=e.target.closest('[data-step]'); if(st){ runStep(pAction.dataset.id,+st.dataset.step); return; }
  const rs=e.target.closest('[data-resolve]'); if(rs){ const id=rs.dataset.resolve; confirmBox({title:'Шийдвэрлэсэн гэж тэмдэглэх үү?',lead:MODULES.find(m=>m.id===id).name,
    rows:[['Үр дүн','Дохио хаагдаж, үйл явдлын түүхэнд хадгалагдана'],['Дараа нь','Мэдрэгч дахин асуудал илрүүлбэл шинэ дохио гарна'],['Буцаах','Буцаах боломжгүй, гэхдээ түүхээс харж болно',1]],ok:'Тэмдэглэх',run:()=>resolve(id)}); return; }
  const b=e.target.closest('.chips button'); if(b){ const inp=pBody.querySelector('.ask input'); if(inp){ inp.value=b.textContent; inp.focus(); } } });
document.querySelectorAll('.seg button').forEach(b=>b.addEventListener('click',()=>{ phaseMode=b.dataset.phase;
  document.querySelectorAll('.seg button').forEach(x=>x.setAttribute('aria-pressed',x===b?'true':'false')); applyPhase(); }));

/* clock */
const clockEl=document.getElementById('clock');
function tick(){ const d=new Date(); clockEl.textContent=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); if(phaseMode==='auto') applyPhase(); }
tick(); setInterval(tick,30000);

/* ---------- interaction: drag rotate, pinch/wheel zoom, tap pick ---------- */
const ray=new THREE.Raycaster(), ndc=new THREE.Vector2();
let rotY=0, rotGoal=0; const pointers=new Map(); let dragStart=null, moved=false, pinchD=0, pinchZ=1;
const cv=renderer.domElement;
cv.addEventListener('pointerdown',e=>{ cv.setPointerCapture(e.pointerId); pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===1){ dragStart={x:e.clientX,rot:rotGoal}; moved=false; }
  if(pointers.size===2){ const [a,b]=[...pointers.values()]; pinchD=Math.hypot(a.x-b.x,a.y-b.y); pinchZ=zoomGoal; } });
cv.addEventListener('pointermove',e=>{ if(!pointers.has(e.pointerId)){ hover(e); return; } pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===2){ const [a,b]=[...pointers.values()]; const d=Math.hypot(a.x-b.x,a.y-b.y); zoomGoal=Math.min(2.6,Math.max(0.8,pinchZ*d/pinchD)); moved=true; return; }
  if(dragStart){ const dx=e.clientX-dragStart.x; if(Math.abs(dx)>6){ moved=true; cv.classList.add('dragging'); } rotGoal=Math.max(-0.75,Math.min(0.75,dragStart.rot+dx*0.004)); } });
const up=e=>{ pointers.delete(e.pointerId); cv.classList.remove('dragging');
  if(pointers.size===0){ if(!moved && dragStart) pick(e); dragStart=null; } };
cv.addEventListener('pointerup',up); cv.addEventListener('pointercancel',up);
cv.addEventListener('wheel',e=>{ e.preventDefault(); zoomGoal=Math.min(2.6,Math.max(0.8,zoomGoal*(e.deltaY>0?0.92:1.08))); },{passive:false});
function hitId(e){ const r=cv.getBoundingClientRect(); ndc.set((e.clientX-r.left)/r.width*2-1, -(e.clientY-r.top)/r.height*2+1);
  ray.setFromCamera(ndc,camera); const hits=ray.intersectObjects(pickables,true);
  for(const h of hits){ let o=h.object; while(o){ if(o.userData.id) return o.userData.id; o=o.parent; } } return null; }
function pick(e){ const id=hitId(e); if(id) openOr(id,tiles[id]?tiles[id].label:null); else deselect(); }
let hoverId=null;
const tipEl=document.getElementById('tip');
function hover(e){ if(e.pointerType!=='mouse') return; const id=hitId(e); if(id!==hoverId){ hoverId=id; cv.style.cursor=id?'pointer':''; }
  const m=id&&MODULES.find(x=>x.id===id);
  if(m){ tipEl.hidden=false; tipEl.innerHTML=`<i style="background:${STATUS_DOT[m.status]}"></i>${m.name}${m.status==='off'?'':` <b>${m.metric}</b>`}`; tipEl.style.transform=`translate(${e.clientX+16}px,${e.clientY+14}px)`; } else tipEl.hidden=true; }
cv.addEventListener('pointerleave',()=>{ hoverId=null; tipEl.hidden=true; });

/* ---------- layout & loop ---------- */
function resize(){ const w=innerWidth, h=innerHeight; renderer.setSize(w,h); const aspect=w/h;
  let halfW = 8.6, halfH = Math.max(6.9, halfW/aspect); halfW = halfH*aspect;
  if(isNarrow()){ halfW = 7.8; halfH = halfW/aspect; }
  else { const free=Math.max(0.6,(h-abH()-56)/h); const k=Math.min(1.05,0.8/free); halfW*=k; halfH*=k; }
  camera.userData={halfW,halfH}; }
addEventListener('resize',resize); resize(); applyPhase();
/* palette preview: #pal-a … #pal-e picks a colour palette (light ones show in day mode, pal-c is the night palette) */
function applyPalette(){ if(/^#m-/.test(location.hash)) return; const m=location.hash.match(/pal-([a-n])/); const r=document.documentElement;
  if(!m){ applyPhase(); return; } r.dataset.pal=m[1]; phaseMode='cgjmn'.includes(m[1])?'night':'day';
  document.querySelectorAll('.seg button').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.phase===phaseMode))); applyPhase(); }
addEventListener('hashchange',applyPalette); applyPalette();

const proj=new THREE.Vector3(), clock=new THREE.Clock(); let simT=0;
const tmpQ=new THREE.Quaternion();
function frame(){
  if(modOpen){ clock.getDelta(); requestAnimationFrame(frame); return; }
  const dt=Math.min(clock.getDelta(),0.05); simT += REDUCED?dt*0.15:dt;
  const k=1-Math.pow(0.0015,dt);
  rotY+=(rotGoal-rotY)*k; world.rotation.y = mode==='grid'?0:rotY;
  zoom+=(zoomGoal-zoom)*k; camTarget.lerp(camTargetGoal,k); viewShift+=(viewShiftGoal-viewShift)*k;
  const {halfW,halfH}=camera.userData; const W=innerWidth, Hh=innerHeight;
  let gx, gy;
  /* centre the land in the free area: below the app header, right of the rail, above the bottom dock/list */
  const abh=abH(), rw=railW();
  const LR=(typeof liveRes==='function')?liveRes():{r:0,b:0};
  if(isNarrow()){ const top=abh+12; const bottom = Hh - Math.max(selected ? panel.offsetHeight : mlist.offsetHeight, LR.b) - 6; gx=W/2; gy=(top+bottom)/2; }
  else { const left=rw, right=W-Math.max(selected?376:0,LR.r), top=abh, bottom=Hh-Math.max(56,LR.b); gx=(left+right)/2; gy=(top+bottom)/2+(bottom-top)*0.02; }
  cx+=(gx-cx)*k; cy+=(gy-cy)*k;
  const offX=-(cx/W-0.5)*2*halfW/zoom, offY=(cy/Hh-0.5)*2*halfH/zoom; // three scales the window around its own centre, so undo zoom
  camera.left=-halfW+offX; camera.right=halfW+offX; camera.top=halfH+offY; camera.bottom=-halfH+offY; camera.zoom=zoom; camera.updateProjectionMatrix();
  camera.position.copy(camTarget).addScaledVector(CAM_DIR,40); camera.lookAt(camTarget);
  sunLight.target.position.copy(camTarget); sunLight.target.updateMatrixWorld(); sunLight.position.copy(camTarget).add(new THREE.Vector3(9,16,2));
  placeSky();
  clouds.forEach((cl,i)=>{ cl.position.copy(cl.userData.base); cl.position.x += Math.sin(simT*0.08+i*2)*0.8; cl.position.z -= Math.sin(simT*0.08+i*2)*0.8; });
  sun.rotation.z = simT*0.05;
  const anyIssue=Object.values(tiles).some(x=>x.mod.status==='alarm'||x.mod.status==='warn');
  Object.values(tiles).forEach(t=>{ const st=t.mod.status;
    const bad=st==='alarm'||st==='warn', dimGoal=st==='off'?1:anyIssue&&!bad&&mode==='main'?1:0; /* an inactive (off) tile is greyed out until it is unlocked */
    t.dim=(t.dim||0)+(dimGoal-(t.dim||0))*k; if(Math.abs(t.dim-dimGoal)<0.002) t.dim=dimGoal;
    const redGoal=st==='alarm'?0.16+0.1*Math.sin(simT*4):st==='warn'?0.08:0; t.red=(t.red||0)+(redGoal-(t.red||0))*k;
    paintTile(t,t.dim,Math.max(0,t.red));
    if(t.label){ const lo=st==='off'?'0.85':(1-0.55*t.dim).toFixed(2); if(t.label.style.opacity!==lo) t.label.style.opacity=lo; }
    const sc=st==='alarm'?1.12+0.015*Math.sin(simT*4):st==='warn'?1.06:1; t.scale=(t.scale||1)+(sc-(t.scale||1))*k; t.group.scale.setScalar(t.scale);
    const lg = Math.max(t.liftGoal, hoverId===t.mod.id?0.16:0, st==='alarm'?0.5:st==='warn'?0.28:0);
    const pulse = st==='alarm' ? 0.55+0.45*Math.sin(simT*5) : st==='warn' ? 0.8+0.2*Math.sin(simT*2.5) : 1;
    t.stripM.color.copy(STRIP_COL[st]||STRIP_COL.ok).multiplyScalar((hoverId===t.mod.id?1.15:0.95)*pulse*(1-0.6*(t.dim||0)));
    const showIcon = st==='alarm'||st==='warn'; t.icon.visible=showIcon && mode==='main';
    if(showIcon){ t.icon.material=ICON_M[st]; t.icon.position.y=2.95+Math.sin(simT*2.2)*0.08; t.icon.scale.setScalar(st==='alarm'&&!ST.ack[t.mod.id]?0.85+0.08*Math.sin(simT*5):0.8); }
    t.halo.material.opacity=st==='alarm'?0.3+0.2*Math.sin(simT*4):st==='warn'?0.18:0;
    t.lift+=(lg-t.lift)*k; t.group.position.y=t.lift; t.spin+=(t.spinGoal-t.spin)*k; t.group.rotation.y=t.spin; if(t.update) t.update(simT); });
  if(aiBubble){ aiBubble.group.parent.getWorldQuaternion(tmpQ); aiBubble.group.quaternion.copy(tmpQ.invert().multiply(camera.quaternion)); }
  if(mode==='grid'){ renderer.setScissorTest(false); renderer.clear(); updatePanels(simT); requestAnimationFrame(frame); return; }
  renderer.render(scene,camera);
  // labels
  const w=innerWidth,h=innerHeight;
  Object.values(tiles).forEach(t=>{ proj.copy(t.anchor); t.group.localToWorld(proj); proj.project(camera);
    const x=(proj.x*0.5+0.5)*w, y=(-proj.y*0.5+0.5)*h; t.label.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,6px)`; });
  requestAnimationFrame(frame);
}
/* ===================== Самбар cards v2 ===================== */
/* Each card draws its module instead of naming it. The name stays in aria-label for screen readers. */
const CAMS=['Хашаа','Баруун тал','Худаг','Гол хаалга','Өвөлжөөний зам','Тэжээлийн агуулах'];
let camSel=0, camHold=0, camShown=-1, camNext=6, camT=0;
const isDarkUI=()=>document.documentElement.dataset.theme==='dark';
const camSvg=(i,w)=>camScene(i%3,w).replace('<svg ','<svg aria-hidden="true" ');
/* satellite tiles for the pasture (same place and imagery as the GPS module) */
const GPS_TILES=(()=>{ const LAT0=45.43, LNG0=100.58, MLAT=111320, MLNG=111320*Math.cos(LAT0*Math.PI/180), z=15, n=2**z;
  const tx=lng=>(lng+180)/360*n, ty=lat=>{ const r=lat*Math.PI/180; return (1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*n; };
  const lngOf=x=>x/n*360-180, latOf=y=>Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI;
  const x0=Math.floor(tx(LNG0-2600/MLNG)), x1=Math.floor(tx(LNG0+4000/MLNG)), y0=Math.floor(ty(LAT0+700/MLAT)), y1=Math.floor(ty(LAT0-1800/MLAT));
  let s=''; for(let x=x0;x<=x1;x++) for(let y=y0;y<=y1;y++){ const mx=(lngOf(x)-LNG0)*MLNG, my=(LAT0-latOf(y))*MLAT, mw=(lngOf(x+1)-lngOf(x))*MLNG, mh=(latOf(y)-latOf(y+1))*MLAT;
    s+=`<image href="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}" x="${mx.toFixed(1)}" y="${my.toFixed(1)}" width="${(mw+1).toFixed(1)}" height="${(mh+1).toFixed(1)}" preserveAspectRatio="none"/>`; }
  return s; })();
const FENCE_SEGS=[['Баруун','M30 132 L28 28'],['Хойд','M28 28 L272 22'],['Зүүн','M272 22 L276 136'],['Урд','M276 136 L30 132']];
const postsOn=(a,b,k)=>Array.from({length:k+1},(_,i)=>{ const x=a[0]+(b[0]-a[0])*i/k, y=a[1]+(b[1]-a[1])*i/k; return `<rect x="${(x-2).toFixed(1)}" y="${(y-6).toFixed(1)}" width="4" height="9" rx="1" fill="#8C6B4A"/>`; }).join('');
Object.assign(ART,{
  water:m=>{ const h=waterHours(), bubs=Array.from({length:7},(_,i)=>`<i class="bub" style="left:${10+i*12}%;animation-delay:${(i*0.7).toFixed(1)}s;--rise:${(60+i*13)%110+40}px"></i>`).join('');
    return `<div class="c-water"><svg class="wsv" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path id="wA" opacity=".35"/><path id="wB" opacity=".9"/></svg>
      ${bubs}<div class="tk" aria-hidden="true"><span style="top:31%">75<i></i></span><span style="top:54%">50<i></i></span><span style="top:77%">25<i></i></span></div>
      <div class="pct"><span id="wPct">${Math.round(ST.waterLevel*100)}%</span><small class="wt" data-tip2="Усны хэм">${ST.waterTemp.toFixed(1)} °C</small></div></div>`; },
  fence:m=>{ const bad=ST.fenceFault;
    const segs=FENCE_SEGS.map(([n,d],i)=>`<path class="seg${bad&&i===3?' bad':''}" d="${d}" pathLength="100"/>`).join('');
    const posts=postsOn([30,132],[28,28],4)+postsOn([28,28],[272,22],8)+postsOn([272,22],[276,136],4)+postsOn([276,136],[30,132],8);
    const hits=FENCE_SEGS.map(([n,d],i)=>`<path class="seg hit" d="${d}" data-tip2="${n} хэсэг: ${bad&&i===3?'тасарсан, 0 кВ':(bad?'7.1':'8.2')+' кВ'}"/>`).join('');
    const sheep=[[90,70],[120,92],[150,64],[190,96],[210,74],[110,110],[170,112]].map(([x,y])=>`<ellipse cx="${x}" cy="${y}" rx="6" ry="3.6" fill="rgba(240,236,220,.85)"/>`).join('');
    return `<div class="c-fence"><svg viewBox="0 0 300 160" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${sheep}${segs}${posts}
      <path class="fpl" d="${bad?'M30 132 L28 28 L272 22 L276 136 L190 134':'M30 132 L28 28 L272 22 L276 136 L30 132'}"/>
      ${bad?'<g transform="translate(150 133)"><path class="spark" d="M-7-9 2-1-3 1 6 10-5 2 0 0z"/></g>':''}
      <g transform="translate(18 120)"><rect width="24" height="20" rx="4" fill="#F2C14E"/><path d="M13 3 7 11h5l-1 6 6-8h-5z" fill="#2A231C"/></g>${hits}</svg></div>`; },
  gate:()=>`<div class="c-gate">${GATES.map((g,i)=>`<button class="gate2 gseg${gateOpen(i)?' open':''}" data-gate="${i}" aria-label="${gateTip(i)}">
      <svg viewBox="0 0 60 64" aria-hidden="true"><path class="flow" d="M6 50h48M44 44l8 6-8 6"/><rect class="post" x="2" y="8" width="6" height="50" rx="2"/><rect class="post" x="52" y="8" width="6" height="50" rx="2"/>
      <g class="leaf"><path d="M8 16h44M8 30h44M8 44h44M8 16v28M52 16v28M8 44 52 16"/></g></svg><b>${g.n}</b></button>`).join('')}</div>`,
  env:m=>{ const tin=-1, tout=-6, warm=Math.max(0,Math.min(1,(tin+15)/25)), inC=`color-mix(in oklab,#E8955A ${Math.round(warm*100)}%,#5F9BE0)`;
    const snow=Array.from({length:16},(_,i)=>`<i class="snow" style="left:${(i*6.4)%100}%;animation-duration:${(3+i%5*0.7).toFixed(1)}s;animation-delay:-${(i*0.37).toFixed(2)}s;--dx:${-10-i%4*8}px;opacity:${.5+(i%3)*.2}"></i>`).join('');
    return `<div class="c-env">${snow}<svg viewBox="0 0 200 140" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <path class="wind" d="M8 34c40-6 70 6 120-2"/><path class="wind" d="M30 52c30-4 50 4 80 0" style="animation-delay:-1.4s"/>
      <path d="M0 118q50-8 100 0t100 0v22H0z" fill="${isDarkUI()?'#2A3E57':'#FFFFFF'}"/>
      <g data-tip2="Хашаанд ${String(tin).replace('-','−')}°, чийгшил 68%, NH₃ 6 ppm"><path d="M58 118V72l42-26 42 26v46z" fill="${inC}" opacity=".9"/><path d="M52 75l48-31 48 31" fill="none" stroke="${isDarkUI()?'#DCE6F2':'#3B4A5C'}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="88" y="92" width="24" height="26" rx="2" fill="rgba(0,0,0,.18)"/><text class="tchip" x="100" y="86" text-anchor="middle" fill="#fff">${String(tin).replace('-','−')}°</text></g>
      <g transform="translate(10 22)" data-tip2="Гадна ${String(tout).replace('-','−')}°, салхи 6 м/с"><rect x="-4" y="-14" width="48" height="22" rx="11" fill="${isDarkUI()?'rgba(255,255,255,.1)':'rgba(255,255,255,.8)'}"/><text x="6" y="2" style="font:700 12px var(--mono)" fill="${isDarkUI()?'#9CC4FF':'#2468B8'}">❄ ${String(tout).replace('-','−')}°</text></g></svg></div>`; },
  feed:m=>{ const d=ST.hayDays, rows=[8,7,6,5,4]; let k=0, s=''; const now=new Date();
    rows.forEach((cnt,r)=>{ const y=96-r*17, x0=100-cnt*12; for(let c=0;c<cnt;c++,k++){ const used=k>=d, day=new Date(now.getTime()+k*864e5);
      s+=`<g class="bale${used?' used':''}" data-tip2="${used?'Дууссан':`${k+1}-р өдөр · ${day.getMonth()+1}/${day.getDate()}`}"><rect x="${x0+c*24}" y="${y}" width="22" height="15" rx="3"/><path d="M${x0+c*24+4} ${y+5}h14M${x0+c*24+4} ${y+10}h14"/></g>`; } });
    return `<div class="c-feed"><svg viewBox="0 0 200 116" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${s}</svg></div>`; },
  camera:m=>{ const w=m.status==='alarm'; if(w) camSel=1;
    const list=CAMS.map((n,i)=>i===camSel?'':`<li data-cam="${i}" class="${w&&i===1?'wolf':''}"><span class="th">${camSvg(i,w&&i===1)}</span><span class="tx"><b>КАМ ${i+1} · ${n}</b><small>${w&&i===1?'Чоно илэрсэн':'Бичиж байна'}</small></span></li>`).join('');
    camShown=camSel;
    return `<div class="c-cam"><div class="cmain"><span id="camMain">${camSvg(camSel,w&&camSel===1)}</span><span class="scan2"></span><em>LIVE</em><time id="camClock">${hhmm(new Date())}</time><span class="nm">КАМ ${camSel+1} · ${CAMS[camSel]}</span></div>
      <ul>${list}</ul></div>`; },
  gps:()=>{ const pins=['Х','Ү','ХА','ХУ','ЗА'];
    return `<div class="c-gps"><svg id="gpsSvg" viewBox="0 -40 1400 1140" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect x="-3000" y="-1000" width="8000" height="4000" fill="#7D8460"/>${GPS_TILES}
      <path class="bnd" d="${pathOf(GPOLY)}Z" fill="rgba(92,196,138,.12)" stroke="#F2C14E" stroke-width="5" stroke-dasharray="18 10"/>
      <g transform="translate(1228 928)" data-tip2="Өвөлжөө"><circle r="26" fill="#fff"/><path d="M-12 4v-10l12-9 12 9v10z" fill="#2F7A4B"/></g>
      <g class="hd" id="g2dots">${GDOTS.map(o=>`<circle r="18" fill="${['#F4EBD3','#8A6343','#C2593A','#D9B36A','#A8502E'][o.h]}"/>`).join('')}</g>
      <g id="g2pins">${pins.map((l,i)=>`<g class="pin" data-tip2="${['Хонин сүрэг','Үхрийн сүрэг','Хээрийн адуу','Хулийн адуу','Зээрдийн адуу'][i]}, ${GDOTS.filter(o=>o.h===i).length} хүзүүвч"><circle class="live" r="44"/><circle r="44" fill="#2F7A4B" stroke="#fff" stroke-width="7"/><text y="${l.length>1?12:16}" text-anchor="middle" style="font:800 ${l.length>1?32:44}px 'Golos Text',sans-serif;fill:#fff">${l}</text></g>`).join('')}</g></svg></div>`; },
  registry:()=>{ const COL=['#4F5D43','#A86F2E','#6B4A32','#B4492C'], COLD=['#F4EBD3','#D9A86A','#B98E6C','#E07A5F'], col=isDarkUI()?COLD:COL;
    const icons=SPECIES.map(([n,v],i)=>Array.from({length:Math.max(1,Math.round(v/20))},()=>`<svg viewBox="0 0 24 24" data-sp="${i}" style="stroke:${col[i]}">${SP_ICON[i]}</svg>`).join('')).join('');
    return `<div class="c-reg"><div class="lg">${SPECIES.map(([n,v],i)=>`<button data-sp="${i}" data-tip2="${n}: ${v} толгой"><i style="background:${col[i]}"></i>${v}</button>`).join('')}</div><div class="herd" aria-hidden="true">${icons}</div></div>`; },
  drone:m=>{ const on=m.status!=='off';
    const body=`<g class="${on?'bob':''}"><rect x="42" y="46" width="16" height="9" rx="3" fill="var(--ci)"/><path d="M42 48 33 41M58 48l9-7M42 53l-9 7M58 53l9 7" stroke="var(--ci)" stroke-width="2"/>
      ${[[31,40],[69,40],[31,61],[69,61]].map(([x,y])=>`<ellipse class="${on?'prop':''}" cx="${x}" cy="${y}" rx="8" ry="2.2" fill="none" stroke="var(--ci)" stroke-width="1.6"/>`).join('')}</g>`;
    return `<div class="c-drone"><div class="orb"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="ring" cx="50" cy="50" r="46"/><circle class="ring" cx="50" cy="50" r="32" opacity=".6"/>
      <g class="sat"><circle cx="50" cy="4" r="3.4" fill="${on?'var(--c-green)':'var(--ci2)'}"/></g>${body}</svg></div>${on?'':'<button data-act="drone">Идэвхжүүлэх</button>'}</div>`; }
});
/* ---- v3 cards: gates ring, env chart, feed planner, registry explorer ---- */
let gSel=-1, gHold=false, envMet='t', feedT=21, regSel=0, regHold=0, regNext=5;
const polar=(a,r)=>[60+r*Math.cos(a*Math.PI/180),60+r*Math.sin(a*Math.PI/180)];
const gateArc=(i,N)=>{ const gap=N>1?Math.min(10,90/N):0, a0=-90+i*360/N+gap/2, a1=-90+(i+1)*360/N-gap/2, [x0,y0]=polar(a0,50), [x1,y1]=polar(a1,50); return `M${x0.toFixed(2)} ${y0.toFixed(2)}A50 50 0 ${a1-a0>180?1:0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; };
const gateFocus=()=>gSel>=0?gSel:Math.max(0,GATES.findIndex((g,i)=>gateOpen(i)));
const GATE_ICON='<svg viewBox="0 0 60 64" aria-hidden="true"><rect class="post" x="2" y="8" width="6" height="50" rx="2"/><rect class="post" x="52" y="8" width="6" height="50" rx="2"/><g class="leaf"><path d="M8 16h44M8 30h44M8 44h44M8 16v28M52 16v28M8 44 52 16"/></g></svg>';
function gateCtr(){ const i=gateFocus(), o=gateOpen(i); return `<div class="ctr${o?' open':''}">${GATE_ICON}</div>`; }
ART.gate=()=>{ const N=GATES.length, op=GATES.filter((g,i)=>gateOpen(i)).length;
  return `<div class="c-g3"><div class="ring"><svg viewBox="0 0 120 120">${GATES.map((g,i)=>`<path class="gs${gateOpen(i)?' open':''}${i===gateFocus()?' sel':''}" style="--k:${i}" pathLength="100" data-ix data-g="${i}" d="${gateArc(i,N)}" data-tip2="${g.full}: ${gateOpen(i)?'нээлттэй':'хаалттай'}"/>`).join('')}</svg>${gateCtr()}</div>
    <div class="flowc"><div class="fl" data-tip2="Хашаан дотор"><b>1 279</b><span class="lb">дотор</span></div><div class="fl" data-tip2="Хашаанаас гадна"><b>5</b><span class="lb">гадаа</span></div><div class="fl op" data-tip2="${op} нээлттэй, ${N-op} хаалттай"><b>${op}/${N}</b><span class="lb">нээлттэй</span></div></div></div>`; };
/* fence: the measured voltage sits inside the fence */
{ const _f=ART.fence; ART.fence=m=>{ const bad=ST.fenceFault, v=bad?'0.0':'8.2';
  let s=_f(m).replace(/<ellipse cx="[^"]+" cy="[^"]+" rx="6" ry="3.6" fill="rgba\(240,236,220,.85\)"\/>/g,'');
  const read=`<text class="kv${bad?' bad':''}" x="150" y="86" text-anchor="middle">${v}<tspan class="kvu" dx="4">кВ</tspan></text><path class="osc" d="M92 104h30l5-12 6 22 5-10h20l5-12 6 22 5-10h22l5-12 6 22 5-10h26"/>`;
  return s.replace('<path class="fpl"',read+'<path class="fpl"'); }; }
LINE.fence=m=>m.status==='alarm'?`${FENCE_PLACE} тасарсан`:'Бүх хэсэгт гүйдэл хэвийн';
/* env: 24 h history + 16 h forecast */
const ENV_N=40, ENV_NOW=24;
const ENV_D=(()=>{ const h0=new Date().getHours(); const tin=[],tout=[],hum=[],nh3=[];
  for(let k=0;k<ENV_N;k++){ const hr=(h0-ENV_NOW+k+48)%24, day=Math.cos((hr-14)/24*2*Math.PI), storm=k>=ENV_NOW+12?(k-ENV_NOW-12)*1.1:0;
    tout.push(+(-9+5*day-storm+Math.sin(k*1.7)*.6).toFixed(1)); tin.push(+(-2.5+2*day-storm*.35+Math.sin(k*1.3)*.3).toFixed(1));
    hum.push(Math.round(66+6*Math.sin(k/4)+(k>ENV_NOW+10?6:0))); nh3.push(+(5+2*Math.sin(k/5+1)+(hr>20||hr<6?1.5:0)).toFixed(1)); }
  return {tin,tout,hum,nh3,h0}; })();
const ENV_MET={t:['Хэм','°',[ENV_D.tin,ENV_D.tout]],h:['Чийг','%',[ENV_D.hum]],g:['NH₃',' ppm',[ENV_D.nh3]]};
const fmtT=v=>String(v).replace('-','−');
function envPath(arr,lo,hi,from,to){ let d=''; for(let k=from;k<=to;k++){ const x=k/(ENV_N-1)*100, y=8+(1-(arr[k]-lo)/(hi-lo))*84; d+=(k===from?'M':'L')+x.toFixed(2)+' '+y.toFixed(2); } return d; }
ART.env=()=>{ const [nm,u,ser]=ENV_MET[envMet], all=ser.flat(), lo=Math.min(...all)-1, hi=Math.max(...all)+1;
  const lines=ser.map((a,j)=>`<path class="l${j+1} hist" pathLength="100" d="${envPath(a,lo,hi,0,ENV_NOW)}"/><path class="l${j+1} fc" d="${envPath(a,lo,hi,ENV_NOW,ENV_N-1)}"/>`).join('');
  const sx=(ENV_NOW+14)/(ENV_N-1)*100, nx=ENV_NOW/(ENV_N-1)*100, cur=ser.map(a=>a[ENV_NOW]);
  const snow=Array.from({length:8},(_,i)=>`<i class="snow" style="left:${(i*13)%100}%;animation-duration:${(4+i%3)}s;animation-delay:-${i*.6}s"></i>`).join('');
  return `<div class="c-env c-e3">${snow}<div class="etop"><div class="now">${fmtT(cur[0])}${u}${cur[1]!==undefined?`<small>гадна ${fmtT(cur[1])}${u}</small>`:`<small>хашаанд</small>`}</div>
    <div class="ix-tabs" role="group" aria-label="Хэмжигдэхүүн">${Object.entries(ENV_MET).map(([k,v])=>`<button data-ix data-met="${k}" aria-pressed="${k===envMet}">${v[0]}</button>`).join('')}</div></div>
    <div class="ch" data-ix data-env><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${envMet==='t'?`<rect class="storm" x="${sx}" y="0" width="${100-sx}" height="100"/>`:''}
      <line class="nowl" x1="${nx}" x2="${nx}" y1="0" y2="100"/>${lines}<line class="xh" x1="0" x2="0" y1="0" y2="100"/></svg>
      <span class="dot" style="background:#E8955A"></span><span class="dot" style="background:#5F9BE0"></span>${ser.map((a,j)=>`<span class="nowdot" style="left:${nx}%;top:${8+(1-(a[ENV_NOW]-lo)/(hi-lo))*84}%;--c:${j?'#5F9BE0':'#E8955A'}"></span>`).join('')}
      <div class="ax"><span>−24ц</span><span>Одоо</span><span>${envMet==='t'?'Шуурга':'+16ц'}</span></div></div></div>`; };
LINE.env=()=>`Хашаанд ${fmtT(ENV_D.tin[ENV_NOW])}°, хөлдөх аюулгүй`;
function envScrub(e,ch){ const r=ch.getBoundingClientRect(), k=Math.max(0,Math.min(ENV_N-1,Math.round((e.clientX-r.left)/r.width*(ENV_N-1)))), [nm,u,ser]=ENV_MET[envMet], all=ser.flat(), lo=Math.min(...all)-1, hi=Math.max(...all)+1;
  const x=k/(ENV_N-1)*100; const xh=ch.querySelector('.xh'); xh.setAttribute('x1',x); xh.setAttribute('x2',x); xh.style.opacity=1;
  ch.querySelectorAll('.dot').forEach((d,j)=>{ if(!ser[j]){ d.style.opacity=0; return; } d.style.left=x+'%'; d.style.top=(8+(1-(ser[j][k]-lo)/(hi-lo))*84)+'%'; d.style.opacity=1; });
  const hr=(ENV_D.h0-ENV_NOW+k+48)%24, when=k===ENV_NOW?'Одоо':`${k<ENV_NOW?'':'Таамаг · '}${String(hr).padStart(2,'0')}:00`;
  const p=ch.closest('.pnl'), tip=p.querySelector('.tip2'), pr=p.getBoundingClientRect();
  tip.textContent=`${when} · ${envMet==='t'?`хашаанд ${fmtT(ser[0][k])}°, гадна ${fmtT(ser[1][k])}°`:`${nm} ${ser[0][k]}${u}`}`;
  tip.style.left=(r.left+x/100*r.width-pr.left)+'px'; tip.style.top=(r.top-pr.top+4)+'px'; tip.style.opacity=1; }
/* feed: drag the line to a target day, see if hay lasts */
const FEED_T_DAY=0.76;
const feedDate=k=>{ const x=new Date(Date.now()+k*864e5); return `${x.getMonth()+1}/${x.getDate()}`; };
const feedTon=n=>(n*FEED_T_DAY).toFixed(1).replace('.0','');
ART.feed=m=>{ const left=ST.hayDays, tot=ST.hayTotalDays, used=tot-left;
  const bars=Array.from({length:tot},(_,k)=>`<i class="${k<used?'u':'r'}" data-fb="${k}"></i>`).join('');
  return `<div class="c-f4"><div class="hd"><b>${left}<small>хоногийн өвс</small></b><span class="fhint">${feedDate(left)} хүртэл</span></div>
    <div class="fbars" style="--used:${used};--tot:${tot}">${bars}<em class="today" style="left:${used/tot*100}%">Өнөөдөр</em></div>
    <div class="flg"><span data-fg="all"><i></i>Бэлтгэсэн <b>${feedTon(tot)} т</b></span><span data-fg="u"><i></i>Хэрэглэсэн <b>${feedTon(used)} т</b></span><span data-fg="r"><i></i>Үлдсэн <b>${feedTon(left)} т</b></span></div></div>`; };
/* feed: hover a bar for its day, hover the legend to isolate a group */
ggrid.addEventListener('pointerover',e=>{ const box=e.target.closest('.c-f4'); if(!box){ feedReset(); return; } const hint=box.querySelector('.fhint'), used=ST.hayTotalDays-ST.hayDays;
  const b=e.target.closest('[data-fb]'), g=e.target.closest('[data-fg]');
  box.querySelectorAll('.fbars i.on').forEach(x=>x.classList.remove('on')); box.dataset.focus=g?g.dataset.fg:'';
  if(b){ const k=+b.dataset.fb; b.classList.add('on'); const off=k-used; hint.textContent=off<0?`${feedDate(off)} · хэрэглэсэн ${FEED_T_DAY} т`:`${feedDate(off)} · ${k-used+1} дэх хоногийн өвс`; hint.classList.add('live'); }
  else { hint.textContent=`${feedDate(ST.hayDays)} хүртэл`; hint.classList.remove('live'); } });
const feedReset=()=>{ ggrid.querySelectorAll('.c-f4').forEach(box=>{ box.dataset.focus=''; box.querySelectorAll('.fbars i.on').forEach(x=>x.classList.remove('on')); const h=box.querySelector('.fhint'); h.textContent=`${feedDate(ST.hayDays)} хүртэл`; h.classList.remove('live'); }); };
ggrid.addEventListener('pointerleave',feedReset);
LINE.feed=m=>`Өдөрт 0.76 т (≈38 боодол)${m.status==='ok'?'':m.status==='alarm'?', яаралтай захиал':', захиалах цаг'}`;
function feedSet(e,tl){ const r=tl.getBoundingClientRect(), T=Math.max(1,Math.min(30,Math.round((e.clientX-r.left)/r.width*30))); if(T===feedT) return; feedT=T;
  const el=tl.closest('.art'); el.innerHTML=ART.feed(MODULES.find(x=>x.id==='feed')); }
/* registry: browse species */
const REG_SPLIT=[[540,62,210],[230,28,98],[46,6,22],[24,5,13]], REG_COL=['#E3B94F','#5C8F5A','#7DB3E6'];
ART.registry=()=>{ const i=regSel, [n,v]=SPECIES[i], sp=REG_SPLIT[i], col=isDarkUI()?['#F4EBD3','#D9A86A','#B98E6C','#E07A5F'][i]:['#4F5D43','#A86F2E','#6B4A32','#B4492C'][i];
  return `<div class="c-r3"><div class="ix-tabs" role="tablist">${SPECIES.map(([sn,sv],k)=>`<button data-ix data-rsp="${k}" aria-pressed="${k===i}">${sn}</button>`).join('')}</div>
    <div class="bd">
    <div class="nums"><b><span data-cu>${v}</span><small>толгой ${n.toLowerCase()}</small></b>
      <div class="bar">${['Эм','Эр','Төл'].map((l,k)=>`<i style="flex:${sp[k]};background:${REG_COL[k]};animation-delay:${k*90}ms" data-tip2="${l}: ${sp[k]}"></i>`).join('')}</div>
      <div class="bl">${['Эм','Эр','Төл'].map((l,k)=>`<span style="--c:${REG_COL[k]}">${l} ${sp[k]}</span>`).join('')}</div></div></div></div>`; };
LINE.registry=()=>'Нийт 1 284 толгой, +12 энэ сард';
function reRender(id){ const el=document.querySelector(`.pnl[data-id="${id}"] .art`); if(el) el.innerHTML=ART[id](MODULES.find(x=>x.id===id)); return el; }
ggrid.addEventListener('click',e=>{ const x=e.target.closest('[data-ix]'); if(!x) return; e.stopPropagation();
  if(x.dataset.g!==undefined){ gSel=+x.dataset.g; reRender('gate'); }
  else if(x.dataset.met){ envMet=x.dataset.met; reRender('env'); }
  else if(x.dataset.rsp!==undefined){ regSel=+x.dataset.rsp; regHold=camT+20; const el=reRender('registry'); const b=el&&el.querySelector('[data-cu]'); if(b) countUp(b,600); }
  else if(x.dataset.feed!==undefined) feedSet(e,x); },true);
ggrid.addEventListener('pointermove',e=>{ const ch=e.target.closest('[data-env]'); if(ch) envScrub(e,ch);
  const tl=e.target.closest('[data-feed]'); if(tl&&(e.buttons||e.pointerType==='mouse')) feedSet(e,tl);
  const gs=e.target.closest('.c-g3 .gs'); if(gs&&+gs.dataset.g!==gateFocus()&&!gHold){ gSel=+gs.dataset.g; const r=gs.closest('.ring'); r.querySelectorAll('.gs').forEach(p=>p.classList.toggle('sel',p===gs)); r.querySelector('.ctr').outerHTML=gateCtr(); } });
ggrid.addEventListener('pointerleave',e=>{ ggrid.querySelectorAll('.c-e3 .xh,.c-e3 .dot').forEach(n=>n.style.opacity=0); },true);
/* keep the ring and the center gate in sync with the live gate state */
function syncGates(){ const r=document.querySelector('.c-g3 .ring'); if(!r) return; r.querySelectorAll('.gs').forEach(p=>p.classList.toggle('open',gateOpen(+p.dataset.g)));
  const c=r.querySelector('.ctr'), o=gateOpen(gateFocus()); if(c&&c.classList.contains('open')!==o){ c.classList.toggle('open',o); }
  const ob=document.querySelector('.c-g3 .fl.op b'); if(ob){ const N=GATES.length, op=GATES.filter((g,i)=>gateOpen(i)).length; ob.textContent=op+'/'+N; ob.parentElement.dataset.tip2=op+' нээлттэй, '+(N-op)+' хаалттай'; } }
function cycleRegistry(t){ if(t>regNext&&t>regHold&&!document.querySelector('.pnl[data-id="registry"]:hover')){ regNext=t+5; regSel=(regSel+1)%SPECIES.length; reRender('registry'); } }

LINE.gate=()=>gateLine();
{ const _rp=renderPanels; renderPanels=function(){ _rp(); const dk=isDarkUI();
    ggrid.querySelectorAll('.pnl').forEach(p=>p.classList.toggle('dk',dk||['camera','gps','drone'].includes(p.dataset.id))); }; }
/* live motion for the cards */
{ const _up=updatePanels; updatePanels=function(t){ _up(t);
  const wa=document.getElementById('wA'), wb=document.getElementById('wB');
  if(wa&&wb){ const lv=waterLvl==null?ST.waterLevel:waterLvl, top=100-92*lv, hov=wa.closest('.pnl').matches(':hover')?1.4:1;
    const m=MODULES.find(x=>x.id==='water'), col=m.status==='alarm'?'var(--c-red)':m.status==='warn'?'var(--c-amber)':(isDarkUI()?'#3A6E9E':'#9CC3EA');
    const wave=(ph,amp)=>{ let d=`M0 ${top}`; for(let x=0;x<=100;x+=4) d+=` L${x} ${(top+Math.sin(x/8+ph)*amp*hov).toFixed(2)}`; return d+' L100 100 L0 100Z'; };
    wa.setAttribute('d',wave(t*0.7+1,1.3)); wb.setAttribute('d',wave(-t*0.9,0.9)); wa.setAttribute('fill',col); wb.setAttribute('fill',col);
    const p=document.getElementById('wPct'); if(p) p.textContent=Math.round(lv*100)+'%'; }
  ggrid.querySelectorAll('.c-gate .gate2').forEach(b=>b.classList.toggle('open',gateOpen(+b.dataset.gate)));
  const g2=document.getElementById('g2dots'); if(g2){ const acc=[[0,0,0],[0,0,0],[0,0,0],[0,0,0],[0,0,0]], md=new Date(), day=dayF(md.getHours()*60+md.getMinutes());
    [...g2.children].forEach((c,i)=>{ const o=GDOTS[i], camp=[1228,928], graze=[[520,360],[380,780],[1120,330],[760,210],[330,520]][o.h], f=o.h>=2?1:day;
      const cx=camp[0]+(graze[0]-camp[0])*f+Math.cos(o.a+t*0.3)*90*o.r*(0.3+f), cy=camp[1]+(graze[1]-camp[1])*f+Math.sin(o.a+t*0.25)*70*o.r*(0.3+f);
      c.setAttribute('cx',cx.toFixed(0)); c.setAttribute('cy',cy.toFixed(0)); acc[o.h][0]+=cx; acc[o.h][1]+=cy; acc[o.h][2]++; });
    [...document.getElementById('g2pins').children].forEach((g,h)=>g.setAttribute('transform',`translate(${(acc[h][0]/acc[h][2]).toFixed(0)} ${(acc[h][1]/acc[h][2]-70).toFixed(0)})`)); }
  /* camera: rotate the big feed every 6 s unless the user picked one or a wolf is on screen */
  const cm=document.getElementById('camMain');
  const gs=document.getElementById('gpsSvg'); if(gs){ const r=gs.closest('.pnl').getBoundingClientRect(); if(r.width&&r.height){ const a=r.width/r.height, H=a>1.4?1140:1400, W=Math.max(1400,H*a); const vb=`${(700-W/2).toFixed(0)} ${(530-H/2).toFixed(0)} ${W.toFixed(0)} ${H}`; if(gs.getAttribute('viewBox')!==vb) gs.setAttribute('viewBox',vb); } }
  syncGates(); cycleRegistry(t);
  camT=t; if(cm){ if(!ST.wolf&&t>camHold&&t>camNext){ camNext=t+6; camSel=(camSel+1)%CAMS.length; swapCam(); }
    const ck=document.getElementById('camClock'); if(ck) ck.textContent=new Date().toTimeString().slice(0,8); } }; }
function swapCam(){ const el=document.querySelector('.pnl[data-id="camera"] .art'); if(!el) return; el.innerHTML=ART.camera(MODULES.find(x=>x.id==='camera'));
  const mn=el.querySelector('.cmain'); if(mn&&!REDUCED){ mn.classList.add('fade'); } }
ggrid.addEventListener('click',e=>{ const li=e.target.closest('.c-cam li[data-cam]'); if(li){ e.stopPropagation(); camSel=+li.dataset.cam; camHold=camT+20; swapCam(); return; }
  const sp=e.target.closest('.c-reg .lg button'); if(sp){ e.stopPropagation(); const r=sp.closest('.c-reg'), on=r.dataset.sp===sp.dataset.sp;
    r.classList.toggle('hl',!on); r.dataset.sp=on?'':sp.dataset.sp; r.querySelectorAll('.herd svg').forEach(s=>s.classList.toggle('on',!on&&s.dataset.sp===sp.dataset.sp)); } },true);
/* small hover tooltips on parts of a card */
ggrid.addEventListener('pointerover',e=>{ const el=e.target.closest('[data-tip2]'); const p=e.target.closest('.pnl'); if(!p) return; const tip=p.querySelector('.tip2'); if(!tip) return;
  if(!el){ if(!e.target.closest('.gseg')) tip.style.opacity=0; return; }
  const r=el.getBoundingClientRect(), pr=p.getBoundingClientRect(); tip.textContent=el.dataset.tip2; tip.style.left=(r.left+r.width/2-pr.left)+'px'; tip.style.top=(r.top-pr.top)+'px'; tip.style.opacity=1; });

/* ===================== profile page ===================== */
const profileEl=document.getElementById('profile');
const PF={owner:{full:'Б. Дорж',name:'Дорж',role:'Эзэн',phone:'9911 4521',farm:'Хүрэн толгойн өвөлжөө',place:'Жинст, Баянхонгор',since:'2024 оны 3-р сараас'},
  viewer:{full:'Г. Бат',name:'Бат',role:'Туслах малчин',phone:'8805 1290',farm:'Хүрэн толгойн өвөлжөө',place:'Жинст, Баянхонгор',since:'2025 оны 9-р сараас'}};
const pfMe=()=>PF[ROLE==='owner'?'owner':'viewer'];
const PI={pin:'<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
  phone:'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  cal:'<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  edit:'<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  gear:'<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5"/>',
  back:'<path d="M14.5 5 8 12l6.5 7"/>', check:'<path d="m5 12.5 4.5 4.5L19 7.5"/>', x:'<path d="M7 7l10 10M17 7 7 17"/>'};
const pi=k=>`<svg viewBox="0 0 24 24" aria-hidden="true">${PI[k]}</svg>`;
const TEAM=[['Дорж','Эзэн, бүх эрх','owner','#2F7A4B'],['Сараа','Гэр бүл, харах ба удирдах','control','#6B5BA8'],['Бат','Туслах малчин, зөвхөн харах','viewer','#B07A1C'],['Д.Ганбаатар','Малын эмч, бүртгэл ба эрүүл мэнд','vet','#2468B8']];
const SEASONS=[['Хаваржаа','Улаан хад','4 – 5 сар'],['Зуслан','Голын хөвөө','6 – 8 сар'],['Намаржаа','Шар нуруу','9 – 10 сар'],['Өвөлжөө','Хүрэн толгой','11 – 3 сар']];
const seasonIdx=()=>{ const m=new Date().getMonth()+1; return m>=4&&m<=5?0:m>=6&&m<=8?1:m>=9&&m<=10?2:3; };
const RIGHTS=[['Дохио хүлээн авах, мэдэгдэх',1,1],['Камер, газрын зураг харах',1,1],['Насос, хаалга, гэрэл удирдах',1,0],['Дохиоллын босго, тохиргоо өөрчлөх',1,0],['Хэрэглэгч урих, эрх олгох',1,0],['Багц ба төлбөр',1,0]];
const HISTORY=[['08:10','Хойд хаалгыг нээсэн','Дорж','ok','gate'],['Өчигдөр 19:40','Усны савыг 90% хүртэл дүүргэсэн','Насос, автомат','ok','water'],
  ['Өчигдөр 14:05','Хашааны хүчдэл буурсныг хүлээн авсан','Бат','warn','fence'],['10/30','Хүрэн толгойн өвөлжөөнд нүүсэн','Дорж','ok',''],['10/28','12 шинэ мал бүртгэсэн','Д.Ганбаатар','ok','registry']];
let pfEdit=false, pfBack=null;
function renderProfile(){ const me=pfMe(), own=ROLE==='owner', dis=own?'':'disabled', alerts=activeAlerts(), nAl=alerts.filter(x=>x.m.status==='alarm').length;
  const act=MODULES.filter(m=>m.status!=='off').length, tot=SPECIES.reduce((s,x)=>s+x[1],0), si=seasonIdx();
  const stats=[['Нийт мал',tot.toLocaleString('en-US').replace(/,/g,' '),'+12 энэ сард','up'],['Идэвхтэй модуль',`${act} / ${MODULES.length}`,MODULES.some(m=>m.status==='off')?`${MODULES.length-act} идэвхжүүлээгүй`:'Бүгд идэвхтэй',''],
    ['Багийн гишүүд',String(TEAM.length),'1 малын эмч',''],['Нээлттэй дохио',String(alerts.length),alerts.length?(nAl?`${nAl} аюул`:'Анхааруулга'):'Бүгд шийдэгдсэн',alerts.length?'bad':'up']];
  const ident=pfEdit?`<div class="pf-form" data-in>
      <label>Овог, нэр<input id="pfFull" value="${me.full}" autocomplete="name"></label>
      <label>Утас<input id="pfPhone" value="${me.phone}" inputmode="tel" autocomplete="tel"></label>
      <label>Бууцын нэр<input id="pfFarm" value="${me.farm}" ${dis}></label></div>
    <div class="pf-acts" data-in><button class="pf-btn" data-pa="cancel">${pi('x')}Болих</button><button class="pf-btn pri" data-pa="save">${pi('check')}Хадгалах</button></div>`
   :`<div class="pf-name" data-in><h1>${me.full}<span class="pf-role${own?'':' v'}">${me.role}</span></h1>
      <div class="pf-meta"><span>${pi('pin')}${me.farm}, ${me.place}</span><span>${pi('phone')}${me.phone}</span><span>${pi('cal')}${me.since}</span></div></div>
    <div class="pf-acts" data-in><button class="pf-btn" data-pa="edit">${pi('edit')}Профайл засах</button><button class="pf-btn" data-pa="settings">${pi('gear')}Тохиргоо</button></div>`;
  const acts=alerts.map(({m,a})=>`<li class="go" data-pgo="${m.id}"><span class="dot2 ${m.status}"></span><span class="tx"><b>${a.title}</b><small>${m.name}${ST.ack[m.id]?', хүлээн авсан':', хүлээгдэж байна'}</small></span><time>${a.time}</time></li>`).join('')+
    HISTORY.map(([t,x,who,s,id])=>`<li${id?` class="go" data-pgo="${id}"`:''}><span class="dot2 ${s}"></span><span class="tx"><b>${x}</b><small>${who}</small></span><time>${t}</time></li>`).join('');
  profileEl.innerHTML=`<div class="pf-wrap">
    <div class="pf-top" data-in><button class="back" data-pa="close">${pi('back').replace('<svg','<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"')}Буцах</button><h2>Хяналтын самбар / <b>Профайл</b></h2></div>
    <div class="pf-hero"><div class="pf-ban" aria-hidden="true"><span class="sunc"></span><svg viewBox="0 0 1200 90" preserveAspectRatio="none"><path d="M0 90V52l110-24 90 14 140-36 110 26 100-16 150 30 110-22 140 10 120-34 110 24 120-8v74z" fill="var(--pf-hill1)"/><path d="M0 90V66l170-18 150 12 190-20 170 16 150-10 190 18 180-12v38z" fill="var(--pf-hill2)"/></svg></div>
      <div class="pf-id"><div class="pf-av${own?'':' v'}" aria-hidden="true">${me.name[0]}<i title="Онлайн"></i></div>${ident}</div></div>
    <div class="pf-stats">${stats.map(([l,v,s,c])=>`<div class="pf-stat" data-in><small>${l}</small><b data-cu>${v}</b><em class="${c}">${s}</em></div>`).join('')}</div>
    <div class="pf-grid"><div class="pf-col">
      <div class="pf-card" data-in><h3>Миний аж ахуй<button data-pa="camps" ${dis}>Бууц солих</button></h3><p>Улирал бүр нүүхэд хүзүүвч, дрон шинэ бууцад шилжиж, суурин төхөөрөмж хуучин бууцдаа унтарна.</p>
        <div class="pf-steps"><svg class="ln" viewBox="0 0 300 4" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="2" x2="300" y2="2" stroke="var(--pf-line)" stroke-width="3" vector-effect="non-scaling-stroke"/>
          <line class="prog" x1="0" y1="2" x2="${300*si/3}" y2="2" stroke="var(--pf-acc)" stroke-width="3" vector-effect="non-scaling-stroke" pathLength="100"/></svg>
          ${SEASONS.map(([n,p,d],i)=>`<div class="pf-step${i===si?' on':''}" style="--s:${i}"><i></i><b>${n}</b><span>${p}</span><span>${d}</span></div>`).join('')}</div>
        <div class="pf-farm"><div><small>Байршил</small><b>${me.place}</b></div><div><small>Мал</small><b>${SPECIES.map(([n,v])=>v).join(' / ')}</b></div><div><small>Холболт</small><b>${ST.offline?'Тасарсан':'Starlink, хэвийн'}</b></div></div></div>
      <div class="pf-card" data-in><h3>Сүүлийн үйл ажиллагаа<small>${alerts.length?alerts.length+' нээлттэй':'Бүх дохио шийдэгдсэн'}</small></h3><ul class="pf-list">${acts}</ul></div>
    </div><div class="pf-col">
      <div class="pf-card" data-in><h3>Баг<button data-pa="users" ${dis}>Хүн урих</button></h3><ul class="pf-list">${TEAM.map(([n,r,k,c])=>`<li><span class="av" style="background:${c}">${n.replace('Д.','')[0]}</span><span class="tx"><b>${n}</b><small>${r}</small></span>${k===ROLE?'<span class="tag2 me">Та</span>':''}</li>`).join('')}</ul></div>
      <div class="pf-card" data-in><h3>Таны эрх<small>${own?'Бүх эрхтэй':'Эзэн тохируулна'}</small></h3><ul class="pf-list pf-rights">${RIGHTS.map(([n,o,v])=>{ const ok=own?o:v; return `<li><span class="ck${ok?'':' no'}">${pi(ok?'check':'x')}</span><span class="tx"><b>${n}</b></span></li>`; }).join('')}</ul></div>
      ${own?`<div class="pf-card" data-in><h3>Багц<button data-pa="plan">Удирдах</button></h3><div class="pf-chips">${MOD_ORDER.map(id=>{ const m=MODULES.find(x=>x.id===id); return `<span class="${m.status==='off'?'off':''}">${m.name}</span>`; }).join('')}</div>
        <div class="pf-row"><span>Дараагийн нэхэмжлэл<small>11-р сарын 1, QPay</small></span><b>₮189,000</b></div></div>`:''}
      <div class="pf-card" data-in><h3>Аюулгүй байдал<button data-pa="security">Харах</button></h3>
        <div class="pf-row" style="border-top:0;padding-top:0"><span>PIN код<small>Апп нээхэд асууна</small></span><span class="pf-role">Асаалттай</span></div>
        <div class="pf-row"><span>Хоёр шаттай баталгаажуулалт<small>Шинэ төхөөрөмжөөс SMS код</small></span><span class="pf-role">Асаалттай</span></div>
        <div class="pf-row"><span>Нэвтэрсэн төхөөрөмж<small>Энэ tablet, Бат утас, Сараа утас</small></span><b>3</b></div></div>
    </div></div></div>`;
  [...profileEl.querySelectorAll('[data-in]')].forEach((el,i)=>el.style.setProperty('--i',i)); }
function profileEnter(){ if(REDUCED) return; profileEl.classList.remove('enter'); void profileEl.offsetWidth; profileEl.classList.add('enter');
  const pr=profileEl.querySelector('.prog'); if(pr) pr.animate([{strokeDasharray:'100 100',strokeDashoffset:100},{strokeDasharray:'100 100',strokeDashoffset:0}],{duration:1100,delay:600,easing:'cubic-bezier(.4,0,.2,1)',fill:'backwards'});
  profileEl.querySelectorAll('[data-cu]').forEach((n,i)=>setTimeout(()=>countUp(n,900),450+i*60));
  clearTimeout(profileEl._t); profileEl._t=setTimeout(()=>profileEl.classList.remove('enter'),1900); }
function openProfile(){ if(!settingsEl.hidden) closeSettings(); if(modOpen) backToDash(); deselect(); umenu.hidden=true;
  pfEdit=false; pfBack=document.activeElement; renderProfile(); profileEl.hidden=false; profileEl.scrollTop=0; profileEnter();
  const b=profileEl.querySelector('[data-pa="close"]'); if(b) b.focus({preventScroll:true,focusVisible:false}); }
function closeProfile(){ profileEl.hidden=true; pfEdit=false; if(pfBack&&pfBack.focus&&pfBack.isConnected) pfBack.focus({preventScroll:true}); }
profileEl.addEventListener('click',e=>{ const g=e.target.closest('[data-pgo]'); if(g){ const id=g.dataset.pgo; closeProfile(); openOr(id,null); return; }
  const b=e.target.closest('[data-pa]'); if(!b||b.disabled) return; const a=b.dataset.pa;
  if(a==='close') closeProfile();
  else if(a==='edit'){ pfEdit=true; renderProfile(); const f=document.getElementById('pfFull'); if(f) f.focus(); }
  else if(a==='cancel'){ pfEdit=false; renderProfile(); }
  else if(a==='save'){ const me=pfMe(), full=document.getElementById('pfFull').value.trim(), ph=document.getElementById('pfPhone').value.trim(), fa=document.getElementById('pfFarm').value.trim();
    if(!full){ showToast('Нэрээ бичнэ үү'); document.getElementById('pfFull').focus(); return; }
    me.full=full; me.name=full.split(/\s+/).pop(); if(ph) me.phone=ph; if(fa&&ROLE==='owner'){ PF.owner.farm=fa; PF.viewer.farm=fa; document.getElementById('site').textContent=fa; }
    document.getElementById('uName').textContent=me.name; ubtn.textContent=me.name[0]; railStatus();
    pfEdit=false; renderProfile(); showToast('Профайл хадгалагдлаа'); }
  else openSettings(a==='settings'?'notif':a); });
profileEl.addEventListener('keydown',e=>{ if(e.key==='Enter'&&pfEdit&&e.target.matches('input')){ e.preventDefault(); profileEl.querySelector('[data-pa="save"]').click(); } });
document.addEventListener('keydown',e=>{ if(e.key!=='Escape'||profileEl.hidden||!settingsEl.hidden) return; if(pfEdit){ pfEdit=false; renderProfile(); } else closeProfile(); });
umenu.addEventListener('click',e=>{ if(e.target.closest('[data-profile]')) openProfile(); });
{ const _setRole=setRole; setRole=function(r){ _setRole(r); const me=pfMe(); document.getElementById('uName').textContent=me.name; ubtn.textContent=me.name[0]; if(!profileEl.hidden){ pfEdit=false; renderProfile(); } railStatus(); }; }

/* ===================== rail navigation + motion ===================== */
const RAIL_ICON={
  map:'<path d="M12 3 21 8l-9 5-9-5z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
  grid:'<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  water:'<path d="M12 3.5c3.5 4.2 6 7.4 6 10.5a6 6 0 0 1-12 0c0-3.1 2.5-6.3 6-10.5z"/>',
  fence:'<path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/>',
  gate:'<path d="M4 21V4.5M20 21V4.5M4 8h16M4 15h16M9 8v7M15 8v7"/>',
  camera:'<rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="m15.5 10.5 5-3v9l-5-3"/>',
  env:'<path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M12 11v6"/>',
  feed:'<path d="M12 21V7"/><path d="M12 8C9.5 8 8 6.2 8 3.5c2.5 0 4 1.8 4 4.5zm0 0c2.5 0 4-1.8 4-4.5-2.5 0-4 1.8-4 4.5zm0 6.5c-2.5 0-4-1.8-4-4.5 2.5 0 4 1.8 4 4.5zm0 0c2.5 0 4-1.8 4-4.5-2.5 0-4 1.8-4 4.5z"/>',
  drone:'<rect x="9" y="10" width="6" height="4" rx="1"/><path d="M9 11 6.5 8.5M15 11l2.5-2.5M9 13l-2.5 2.5M15 13l2.5 2.5M3 7.5h6.5M14.5 7.5H21M3 16.5h6.5M14.5 16.5H21"/>',
  registry:'<path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.5 1.5 0 0 1 0 2.1l-6.3 6.3a1.5 1.5 0 0 1-2.1 0z"/><circle cx="8" cy="8" r="1.6"/>',
  gps:'<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/><circle cx="12" cy="12" r="6.5"/>',
  moon:'<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>'};
const railEl=document.getElementById('rail'), railTip=document.getElementById('railTip');
const RAIL_NAV=[['map','3D газар'],['grid','Самбар']];
const svgI=k=>`<svg viewBox="0 0 24 24" aria-hidden="true">${RAIL_ICON[k]}</svg>`;
railEl.innerHTML=`<span class="rail-ind" id="railInd"></span>`+
  RAIL_NAV.map(([k,n])=>`<button class="ri" data-k="${k}" aria-label="${n}" data-tip="${n}">${svgI(k)}</button>`).join('')+
  `<span class="sep mods"></span>`+
  MOD_ORDER.map(id=>{ const m=MODULES.find(x=>x.id===id); return `<button class="ri mod" data-k="${id}" aria-label="${m.name}" data-tip="${m.name}">${svgI(id)}<i class="sd"></i></button>`; }).join('')+
  '';
const railInd=document.getElementById('railInd');
/* app header: one bar for every page; search, weather and the user menu live in it */
const abRight=document.getElementById('abRight'), abTitle=document.getElementById('abTitle'), abCrumb=document.getElementById('abCrumb'), abBack=document.getElementById('abBack');
['.top .srch','.top .weather'].forEach(s=>{ const el=document.querySelector(s); if(el) abRight.appendChild(el); });
abRight.insertAdjacentHTML('beforeend','<button class="ab-ic" id="abTheme" aria-label="Өдөр, шөнийн горим солих"></button>');
{ const u=document.querySelector('.top .uwrap'); if(u) abRight.appendChild(u); }
const abTheme=document.getElementById('abTheme');
abTheme.addEventListener('click',()=>{ const r=abTheme.getBoundingClientRect(); toggleTheme(r.left+r.width/2,r.top+r.height/2); });
const AB_NAME={map:'3D газар',grid:'Самбар',settings:'Тохиргоо',profile:'Профайл'};
function abSync(k){ const m=MODULES.find(x=>x.id===k), deep=!!(m||k==='settings'||k==='profile');
  abTitle.innerHTML=m?m.name:deep?AB_NAME[k]:'HerdLink';
  abCrumb.textContent=''; abCrumb.hidden=true; abBack.hidden=!deep; }
abBack.addEventListener('click',()=>{ if(!settingsEl.hidden) closeSettings(); else if(!profileEl.hidden) closeProfile(); else if(modOpen) backToDash(); });
let railKey=null, tipT;
function railActive(){ if(!settingsEl.hidden) return 'settings'; if(!profileEl.hidden) return 'profile'; if(modOpen) return modOpen; return document.body.classList.contains('grid')?'grid':'map'; }
function showTip(b,ms){ if(!b||!b.dataset.tip||innerWidth<=720) return; const r=b.getBoundingClientRect(); railTip.textContent=b.dataset.tip;
  railTip.style.top=(r.top+r.height/2)+'px'; railTip.style.left=(r.right+12)+'px'; railTip.classList.add('on'); clearTimeout(tipT); if(ms) tipT=setTimeout(()=>railTip.classList.remove('on'),ms); }
function railSync(){ const k=railActive(), b=railEl.querySelector(`.ri[data-k="${k}"]`); abSync(k);
  railEl.querySelectorAll('.ri').forEach(x=>x.setAttribute('aria-current',String(x===b)));
  document.body.classList.toggle('setopen',!settingsEl.hidden);
  if(b&&b.offsetParent){ railInd.style.transform=`translate(${b.offsetLeft}px,${b.offsetTop}px)`; railInd.style.opacity='1'; } else railInd.style.opacity='0';
  if(k!==railKey){ const first=railKey===null; railKey=k; if(!first&&b) showTip(b,1300); } }
function railStatus(){ MODULES.forEach(m=>{ const b=railEl.querySelector(`.ri[data-k="${m.id}"]`); if(!b) return;
    b.classList.toggle('off',m.status==='off'); b.querySelector('.sd').className='sd '+m.status;
    b.setAttribute('aria-label',`${m.name}: ${STATUS_TEXT[m.status]}`); });
  const night=document.documentElement.dataset.theme==='dark', tb=document.getElementById('abTheme');
  if(tb){ tb.innerHTML=svgI(night?'sun':'moon'); tb.title=night?'Өдрийн горим':'Шөнийн горим'; }
  const pa=railEl.querySelector('.rav'); if(pa){ pa.textContent=pfMe().name[0]; pa.classList.toggle('v',ROLE!=='owner'); } }
function leaveOverlays(){ if(!settingsEl.hidden) closeSettings(); if(!profileEl.hidden) closeProfile(); if(modOpen) backToDash(); }
railEl.addEventListener('click',e=>{ const b=e.target.closest('.ri'); if(!b) return; const k=b.dataset.k;
  if(k==='map'||k==='grid'){ leaveOverlays(); setMode(k==='grid'?'grid':'main'); }
  else if(k==='profile'){ if(profileEl.hidden) openProfile(); else closeProfile(); }
  else if(k==='settings'){ if(settingsEl.hidden){ if(modOpen) backToDash(); openSettings(); } else closeSettings(); }
  else if(k==='theme'){ const r=b.getBoundingClientRect(); toggleTheme(r.left+r.width/2,r.top+r.height/2); }
  else { if(!settingsEl.hidden) closeSettings(); if(!profileEl.hidden) closeProfile(); const from=modOpen?null:document.querySelector(mode==='grid'?`.pnl[data-id="${k}"]`:`.tag[data-id="${k}"]`); openOr(k,from); }
  railSync(); });
railEl.addEventListener('pointerover',e=>{ const b=e.target.closest('.ri'); if(b) showTip(b); });
railEl.addEventListener('focusin',e=>{ const b=e.target.closest('.ri'); if(b) showTip(b); });
railEl.addEventListener('pointerleave',()=>{ railTip.classList.remove('on'); railEl.querySelectorAll('.ri svg').forEach(s=>s.style.transform=''); });
railEl.addEventListener('focusout',()=>railTip.classList.remove('on'));
/* magnetic dock: icons near the pointer grow, falling off with distance */
if(matchMedia('(pointer:fine)').matches&&!REDUCED) railEl.addEventListener('pointermove',e=>{ if(innerWidth<=720) return;
  railEl.querySelectorAll('.ri').forEach(b=>{ const r=b.getBoundingClientRect(), d=Math.abs(e.clientY-(r.top+r.height/2)), s=1+0.32*Math.max(0,1-d/86);
    b.firstElementChild.style.transform=`scale(${s.toFixed(3)})`; }); });
new MutationObserver(railSync).observe(document.body,{attributes:true,attributeFilter:['class']});
new MutationObserver(railSync).observe(settingsEl,{attributes:true,attributeFilter:['hidden']});
new MutationObserver(railSync).observe(document.getElementById('profile'),{attributes:true,attributeFilter:['hidden']});
new MutationObserver(railSync).observe(document.getElementById('modTitle'),{childList:true});
new MutationObserver(railSync).observe(modwrap,{attributes:true,attributeFilter:['class']});
addEventListener('resize',()=>{ railTip.classList.remove('on'); railSync(); });
{ const _refresh=refresh; refresh=function(){ _refresh(); railStatus(); railSync(); if(!profileEl.hidden&&!pfEdit){ const st=profileEl.scrollTop; renderProfile(); profileEl.scrollTop=st; } }; }
{ const _applyPhase=applyPhase; applyPhase=function(){ _applyPhase(); if(railEl.firstChild) railStatus(); syncFrameTheme(); syncSoloTheme(); }; }
/* an open module page follows the dashboard theme live (adapters listen for "hl-theme") */
function syncFrameTheme(){ if(!modOpen) return; try{ const d=modframe.contentDocument, w=modframe.contentWindow; if(!d||!d.documentElement) return;
  const mode=document.documentElement.dataset.theme==='dark'?'dark':'light'; if(d.documentElement.dataset.theme===mode) return;
  d.documentElement.setAttribute('data-theme',mode); const st=d.getElementById('hl-theme'); if(st) st.textContent=thCSS(mode); w.dispatchEvent(new w.Event('hl-theme')); }catch(_){} }

/* theme: the new palette grows out of the button as a circle */
function toggleTheme(x,y){ const night=document.documentElement.dataset.theme==='dark';
  const apply=()=>{ phaseMode=night?'day':'night'; document.querySelectorAll('.seg button').forEach(s=>s.setAttribute('aria-pressed',String(s.dataset.phase===phaseMode))); applyPhase(); try{ renderer.render(scene,camera); }catch(_){} };
  if(!document.startViewTransition||REDUCED){ apply(); return; }
  const R=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y));
  document.startViewTransition(apply).ready.then(()=>document.documentElement.animate(
    {clipPath:[`circle(0px at ${x}px ${y}px)`,`circle(${R}px at ${x}px ${y}px)`]},
    {duration:700,easing:'cubic-bezier(.22,.9,.22,1)',pseudoElement:'::view-transition-new(root)'})).catch(()=>{}); }

/* numbers count up from zero (number roll) */
const NUM_RE=/\d{1,3}(?:[  ]\d{3})+|\d+(?:\.\d+)?/g;
function countUp(el,dur){ if(REDUCED) return; const final=el.textContent, parts=[]; let last=0, any=false;
  final.replace(NUM_RE,(m,off)=>{ parts.push(final.slice(last,off)); const sep=(m.match(/[  ]/)||[''])[0];
    parts.push({v:parseFloat(m.replace(/[  ]/g,'')),dec:sep?0:(m.split('.')[1]||'').length,sep}); last=off+m.length; any=true; return m; });
  if(!any) return; parts.push(final.slice(last)); const t0=performance.now();
  const fmt=(p,k)=>{ const v=p.v*k; return p.sep?Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g,p.sep):v.toFixed(p.dec); };
  const step=now=>{ if(!el.isConnected||el.textContent===final&&now>t0+dur) return; const k=Math.min(1,(now-t0)/dur), e=1-Math.pow(1-k,3);
    el.textContent=parts.map(p=>typeof p==='string'?p:fmt(p,e)).join(''); if(k<1) requestAnimationFrame(step); else el.textContent=final; };
  requestAnimationFrame(step); }
function stagger(list){ list.forEach((el,i)=>el.style.setProperty('--i',i)); }
let enterT;
function gridEnter(){ if(REDUCED) return; gridView.classList.remove('enter'); void gridView.offsetWidth;
  stagger([...gridView.querySelectorAll('.ghd .ttl,.ghd .kpi,.ghd .clock')]); stagger([...gridView.querySelectorAll('.galerts>*')]);
  [...ggrid.querySelectorAll('.pnl')].forEach((p,i)=>p.style.setProperty('--i',i+2));
  gridView.classList.add('enter'); waterLvl=0;
  ggrid.querySelectorAll('.big2,.donut2 text:first-of-type,.c-r3 [data-cu],.c-g3 .fl b').forEach((n,i)=>setTimeout(()=>countUp(n,900),260+i*40));
  const kv=ggrid.querySelector('.c-fence .kv'); if(kv&&kv.firstChild&&kv.firstChild.nodeType===3){ const fin=kv.firstChild.nodeValue, v=parseFloat(fin), t0=performance.now(); (function s(n){ const k=Math.min(1,(n-t0-300)/900); if(k>0) kv.firstChild.nodeValue=(v*(1-Math.pow(1-k,3))).toFixed(1); if(k<1) requestAnimationFrame(s); else kv.firstChild.nodeValue=fin; })(t0); }
  gridView.querySelectorAll('.kpi b').forEach(n=>countUp(n,800));
  clearTimeout(enterT); enterT=setTimeout(()=>gridView.classList.remove('enter'),2600); }
function mainEnter(){ if(REDUCED) return; document.body.classList.remove('mainenter'); void document.body.offsetWidth;
  stagger([...document.querySelectorAll('#labels .tag')]); stagger([...document.querySelectorAll('.brand>*,.srch,.weather')]);
  document.body.classList.add('mainenter'); clearTimeout(enterT); enterT=setTimeout(()=>document.body.classList.remove('mainenter'),1400); }

/* module pages: blocks rise in one after another and line charts draw themselves */
function frameEnter(d){ if(REDUCED||!d||!d.body) return;
  const st=d.createElement('style'); st.textContent='@keyframes hlIn{from{opacity:0;transform:translateY(14px) scale(.985);filter:blur(8px)}}.hl-in{animation:hlIn .6s cubic-bezier(.22,.9,.22,1) both}';
  d.head.appendChild(st);
  const cand=[...d.body.querySelectorAll('header,section,article,aside,[class*="card"],[class*="panel"],[class*="tile"],[class*="kpi"],[class*="stat"]')]
    .filter(el=>el.getBoundingClientRect().height>24&&!el.parentElement.closest('header,section,article,aside,[class*="card"],[class*="panel"],[class*="tile"],[class*="kpi"],[class*="stat"]'));
  const blocks=(cand.length>1?cand:[...d.body.children]).slice(0,30);
  blocks.forEach((el,i)=>{ el.style.animationDelay=(i*45)+'ms'; el.classList.add('hl-in'); });
  setTimeout(()=>blocks.forEach(el=>{ el.classList.remove('hl-in'); el.style.animationDelay=''; }),blocks.length*45+900);
  let n=0; d.querySelectorAll('svg path,svg polyline').forEach(p=>{ if(n>=60) return; const cs=d.defaultView.getComputedStyle(p);
    if(cs.fill!=='none'||cs.stroke==='none'||(cs.strokeDasharray&&cs.strokeDasharray!=='none')) return;
    let L=0; try{ L=p.getTotalLength(); }catch(_){ return; } if(L<40||L>5000) return; n++;
    p.animate([{strokeDasharray:`${L} ${L}`,strokeDashoffset:L},{strokeDasharray:`${L} ${L}`,strokeDashoffset:0}],{duration:1100,delay:250+n*30,easing:'cubic-bezier(.4,0,.2,1)',fill:'backwards'}); }); }


/* ===== v5: owned-only modules, store, ranked issue stack ===== */
const storeEl=document.createElement('section'); storeEl.className='store'; storeEl.id='store'; storeEl.hidden=true; storeEl.setAttribute('aria-label','Модулийн дэлгүүр');
document.body.appendChild(storeEl);
const STORE_TONE={drone:['#DCE6EC','#35566A'],gate:['#EFE6D6','#6E5428'],env:['#E2EBDD','#3E6347'],camera:['#E6E2EE','#4F4670'],water:['#DDEAF0','#2E6680'],
  fence:['#F1E3DC','#7A3E2C'],feed:['#F2EBD2','#6E5A1E'],gps:['#E0EAE4','#33604A'],registry:['#E8E8E2','#4A5A4F']};
const STORE_WHY={drone:'Бэлчээр, сүргийг агаараас шалгана',gate:'Хаалгыг алсаас нээж хаана',env:'Хашааны хэм, чийгийг хянана',camera:'Чоно, хулгайг шөнө ч илрүүлнэ',
  water:'Усны түвшин, насосыг удирдана',fence:'Хашааны гүйдэл тасрахад мэдэгдэнэ',feed:'Өвс, тэжээлийн нөөцийг тоолно',gps:'Мал бүрийн байршлыг харуулна',registry:'Малын бүртгэл, удам, вакцин'};
function renderStore(){ const off=MOD_ORDER.filter(id=>!isOn(id)), on=MOD_ORDER.filter(isOn);
  storeEl.innerHTML=`<div class="sh"><div><h2>Модулийн дэлгүүр</h2><p>Хэрэгтэйгээ сонгоод идэвхжүүлнэ. Идэвхжүүлсэн модуль цэс болон 3D газар дээр гарч ирнэ.</p></div><button class="sx" data-sx>Хаах</button></div>`+
    (off.length?`<div class="sgrid">${off.map((id,i)=>{ const m=MODULES.find(x=>x.id===id), t=STORE_TONE[id]||['#EEE','#333'], p=MOD_PLAN[id]||['—','—'];
      return `<article class="sc" style="--tone:${t[0]};--deep:${t[1]};--i:${i}"><div class="bg">${svgI(id)}</div><div class="ic">${svgI(id)}</div><h3>${m.name}</h3><p>${STORE_WHY[id]||p[1]}</p>
        <div class="ft"><span class="pr">${p[0]} <small>/ сар</small></span><button data-buy="${id}">Идэвхжүүлэх</button></div></article>`; }).join('')}</div>`
      :`<p class="sempty">Бүх модуль идэвхтэй байна.</p>`)+
    `<p class="sown">Таны модулиуд: <b>${on.map(id=>MODULES.find(m=>m.id===id).name).join(', ')}</b></p>`;
  const c=railEl.querySelector('[data-k="store"] .cnt'); if(c){ c.textContent=off.length; c.hidden=!off.length; } }
function openStore(){ leaveOverlays(); renderStore(); storeEl.hidden=false; storeEl.scrollTop=0; abTitle.textContent='Дэлгүүр'; abBack.hidden=false; istackVis(); }
function closeStore(){ if(storeEl.hidden) return; storeEl.hidden=true; railSync(); istackVis(); }
storeEl.addEventListener('click',e=>{ if(e.target.closest('[data-sx]')){ closeStore(); return; }
  const b=e.target.closest('[data-buy]'); if(b){ activateModule(b.dataset.buy); } });
addEventListener('keydown',e=>{ if(e.key==='Escape'&&!storeEl.hidden) closeStore(); });
abBack.addEventListener('click',()=>closeStore(),true);
railEl.insertAdjacentHTML('beforeend',`<button class="ri" data-k="store" aria-label="Модулийн дэлгүүр" data-tip="Дэлгүүр"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1.2 11.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8z"/><path d="M9 10V6.5a3 3 0 0 1 6 0V10"/></svg><span class="cnt"></span></button>`);
railEl.addEventListener('click',e=>{ const b=e.target.closest('.ri'); if(!b) return;
  if(b.dataset.k==='store'){ e.stopImmediatePropagation(); if(storeEl.hidden) openStore(); else closeStore(); return; }
  closeStore(); },true);
ggrid.addEventListener('click',e=>{ if(e.target.closest('.gostore')){ e.stopPropagation(); openStore(); } },true);
/* activation from the store: close the store before the module page opens */
{ const _on=moduleOn; moduleOn=function(id){ _on(id); closeStore(); }; }

/* ---- ranked issues ---- */
const PRI={camera:0,fence:1,water:2,feed:3};
function rankedIssues(){ return activeAlerts().map(x=>({...x,acked:!!ST.ack[x.m.id]}))
  .sort((a,b)=>(a.acked-b.acked)||((a.m.status==='alarm'?0:1)-(b.m.status==='alarm'?0:1))||((PRI[a.m.id]??9)-(PRI[b.m.id]??9))); }
function whenTx(m){ if(m.id==='water'){ const h=waterHours(); return h<1?'1 цагийн дотор':`${fmtDur(h).replace('≈ ','')}ийн дотор`; }
  if(m.id==='feed') return `${ST.hayDays} хоногийн дотор`; return m.status==='alarm'?'Одоо':'Өнөөдөр'; }
const ISSUE_ACT={water:['Насос асаах',()=>{ ST.waterLevel=0.9; refresh(); showToast('Насос асаалаа, сав дүүрч байна'); }],
  fence:['Батад даалгах',()=>{ ST.ack.fence=true; refresh(); showToast('Батад даалгалаа: урд хашааг засна'); }],
  camera:['Дохио асаах',()=>{ ST.ack.camera=true; refresh(); showToast('Гэрэл, дуут дохио асаалаа'); }],
  feed:['Өвс захиалах',()=>{ ST.ack.feed=true; refresh(); showToast('Өвсний захиалга илгээгдлээ'); }]};
function vizSvg(m){ const c=m.status==='alarm'?'#B9281D':'#C98A12';
  if(m.id==='water'){ const p=Math.max(.04,ST.waterLevel), y=20+80*(1-p);
    return `<svg viewBox="0 0 120 120"><rect x="30" y="18" width="60" height="84" rx="10" fill="none" stroke="#B8C3BC" stroke-width="3"/><clipPath id="vzw"><rect x="32" y="20" width="56" height="80" rx="8"/></clipPath><rect clip-path="url(#vzw)" x="32" y="${y}" width="56" height="${100-y}" fill="${c}" opacity=".85"/><text x="60" y="${Math.min(y-6,92)}" text-anchor="middle" font-size="14" font-weight="700" fill="#1E3326">${Math.round(ST.waterLevel*100)}%</text><circle cx="98" cy="96" r="7" fill="#fff" stroke="#B8C3BC" stroke-width="2.5"/><circle class="pulse" cx="98" cy="96" r="3" fill="${c}"/></svg>`; }
  if(m.id==='fence') return `<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="46" fill="none" stroke="#C9D3CD" stroke-width="5" stroke-dasharray="250 40" transform="rotate(50 60 60)"/><rect x="38" y="44" width="18" height="18" rx="9" fill="none" stroke="#9AA59E" stroke-width="2.5"/><rect x="64" y="40" width="22" height="12" rx="3" fill="none" stroke="#9AA59E" stroke-width="2.5"/><circle cx="60" cy="106" r="8" fill="${c}" opacity=".2"/><circle class="pulse" cx="60" cy="106" r="4.5" fill="${c}"/></svg>`;
  if(m.id==='camera') return `<svg viewBox="0 0 120 120"><path d="M20 92 L100 40 L100 100 Z" fill="${c}" opacity=".1"/><rect x="10" y="84" width="20" height="14" rx="3" fill="#9AA59E"/>${[[60,92],[70,98],[54,100],[66,86]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="4" fill="#fff" stroke="#9AA59E" stroke-width="2"/>`).join('')}<circle cx="92" cy="56" r="10" fill="${c}" opacity=".2"/><circle class="pulse" cx="92" cy="56" r="5" fill="${c}"/></svg>`;
  if(m.id==='feed'){ const n=Math.max(1,Math.min(6,Math.ceil(ST.hayDays/3)));
    return `<svg viewBox="0 0 120 120">${[0,1,2,3,4,5].map(i=>`<rect x="${14+(i%3)*32}" y="${i<3?72:44}" width="28" height="24" rx="5" fill="${i<n?c:'none'}" opacity="${i<n?.75:1}" stroke="${i<n?'none':'#C9D3CD'}" stroke-width="2.5" stroke-dasharray="${i<n?0:'4 4'}"/>`).join('')}<line x1="8" y1="100" x2="112" y2="100" stroke="#9AA59E" stroke-width="2.5"/></svg>`; }
  return `<svg viewBox="0 0 120 120"><circle class="pulse" cx="60" cy="60" r="8" fill="${c}"/></svg>`; }
const VIZ_CAP={water:'Усны сав, насос',fence:'Хашааны шугам',camera:'Камер 2, баруун тал',feed:'Өвсний агуулах'};
const istack=document.createElement('div'); istack.className='istack'; istack.id='istack'; istack.setAttribute('aria-live','polite'); document.body.appendChild(istack);
let fanned=false, lastTop='';
function cardHtml(x,i){ const m=x.m, lv=m.status, f=lv==='alarm'?.82:.45, r=11, L=2*Math.PI*r, act=ISSUE_ACT[m.id];
  return `<article class="ic5 ${lv}${x.acked?' acked':''}" data-id="${m.id}" style="--i:${i}"><div class="body">
    <div class="when">${x.acked?'Хүлээн авсан · ':''}${whenTx(m)}</div>
    <h3>${x.a.title}</h3><p class="sub">${x.a.sub}</p>
    <div class="act">${act&&ROLE==='owner'?`<button class="pri" data-do="${m.id}">${act[0]}</button>`:''}${x.acked?'':`<button data-ack="${m.id}">Хүлээн авлаа</button>`}<button data-more="${m.id}">Дэлгэрэнгүй</button></div></div>
    <button class="viz" data-more="${m.id}" aria-label="${m.name} дэлгэрэнгүй">${vizSvg(m)}<span>${VIZ_CAP[m.id]||m.name}</span></button></article>`; }
function renderStack(){ const list=rankedIssues();
  if(!list.length){ fanned=false; lastTop=''; istack.innerHTML=''; istackVis(); return; }
  if(list.length<2) fanned=false;
  const top=list[0], n=list.length-1, more=n?`<button class="more" data-fan>${fanned?'Хураах':`Өөр ${n} асуудал`}</button>`:'';
  istack.innerHTML=more+`<div class="deck${fanned?' fan':''}">${list.map(cardHtml).join('')}</div>`;
  if(top.m.id!==lastTop&&!REDUCED){ const c=istack.querySelector('.ic5'); c&&c.animate([{opacity:0,transform:'translateY(18px)'},{opacity:1,transform:'none'}],{duration:450,easing:'cubic-bezier(.22,.9,.22,1)'}); }
  lastTop=top.m.id; istackVis(); }
function istackVis(){ document.body.classList.toggle('v5issue',!!istack.querySelector('.ic5')); istack.hidden=!!(modOpen||!settingsEl.hidden||!profileEl.hidden||!storeEl.hidden||document.body.classList.contains('grid')); }
istack.addEventListener('click',e=>{ const t=e.target.closest('button'); if(!t) return;
  if(t.hasAttribute('data-fan')){ fanned=!fanned; renderStack(); return; }
  if(t.dataset.do){ const a=ISSUE_ACT[t.dataset.do]; a&&a[1](); return; }
  if(t.dataset.ack){ ST.ack[t.dataset.ack]=true; refresh(); showToast('Хүлээн авлаа. Бусад гишүүдэд мэдэгдлээ'); return; }
  if(t.dataset.more) openOr(t.dataset.more,t); });
new MutationObserver(istackVis).observe(document.body,{attributes:true,attributeFilter:['class']});
new MutationObserver(istackVis).observe(modwrap,{attributes:true,attributeFilter:['class']});
new MutationObserver(istackVis).observe(settingsEl,{attributes:true,attributeFilter:['hidden']});
new MutationObserver(istackVis).observe(profileEl,{attributes:true,attributeFilter:['hidden']});

/* owned plots are packed into one tidy block (rows centred, no holes), in their usual reading order */
let landKey='', landAnim=0;
function landOwned(){ const all=Object.values(tiles), own=all.filter(t=>isOn(t.mod.id)).sort((a,b)=>(a.mod.grid[1]-b.mod.grid[1])||(a.mod.grid[0]-b.mod.grid[0]));
  pickables.length=0;
  all.forEach(t=>{ t.group.visible=isOn(t.mod.id); }); own.forEach(t=>pickables.push(t.group));
  const key=own.map(t=>t.mod.id).join(); if(key===landKey) return; const first=!landKey; landKey=key;
  const n=own.length, cols=n<=2?n:n<=4?2:3, rows=Math.ceil(n/cols);
  own.forEach((t,i)=>{ const r=Math.floor(i/cols), inRow=Math.min(cols,n-r*cols), c=i%cols;
    t.home={x:(c-(inRow-1)/2)*PITCH, z:(r-(rows-1)/2)*PITCH}; if(first||!t.placed){ t.group.position.x=t.home.x; t.group.position.z=t.home.z; t.placed=true; } });
  const reg=tiles.registry, bub=()=>{ if(aiBubble&&reg){ aiBubble.group.position.x=reg.group.position.x+1.45; aiBubble.group.position.z=reg.group.position.z+0.05; aiBubble.group.visible=false; } };
  cancelAnimationFrame(landAnim); if(first||REDUCED){ own.forEach(t=>{ t.group.position.x=t.home.x; t.group.position.z=t.home.z; }); bub(); return; }
  const t0=performance.now(), from=own.map(t=>({x:t.group.position.x,z:t.group.position.z}));
  (function step(now){ const k=Math.min(1,(now-t0)/700), e=1-Math.pow(1-k,3);
    own.forEach((t,i)=>{ t.group.position.x=from[i].x+(t.home.x-from[i].x)*e; t.group.position.z=from[i].z+(t.home.z-from[i].z)*e; }); bub();
    if(k<1) landAnim=requestAnimationFrame(step); })(t0); }
{ const _r=refresh; refresh=function(){ _r(); landOwned(); renderStack(); if(!storeEl.hidden) renderStore(); else { const c=railEl.querySelector('[data-k="store"] .cnt'); if(c){ const k=MOD_ORDER.filter(id=>!isOn(id)).length; c.textContent=k; c.hidden=!k; } } }; }

/* ===== v6: home page + land is the dashboard ===== */
const homeEl=document.createElement('section'); homeEl.className='home'; homeEl.id='home'; homeEl.setAttribute('aria-label','Нүүр');
homeEl.innerHTML='<div class="hwrap" id="hwrap"></div>'; document.body.appendChild(homeEl);
let view='home';
const ARROW='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
function homeVis(){ homeEl.hidden=!(view==='home'&&!modOpen&&settingsEl.hidden&&profileEl.hidden&&storeEl.hidden); }
function goHome(){ view='home'; if(!settingsEl.hidden) closeSettings(); if(!profileEl.hidden) closeProfile(); if(modOpen) backToDash(); closeStore(); homeVis(); railSync(); }
function goLand(){ view='land'; closeStore(); if(mode!=='main') setMode('main'); homeVis(); railSync(); }
homeEl.addEventListener('click',e=>{ if(e.target.closest('[data-land]')) goLand(); });
/* the issue deck lives on the home page, not on the land */
const hwrap=document.getElementById('hwrap');
function homeVitals(){ const g=MODULES.find(m=>m.id==='gps'), out=[];
  const add=(id,lab,val)=>{ if(isOn(id)) out.push([lab,val]); };
  add('gps','Мал',ST.herd!=null?ST.herd.toLocaleString('ru-RU'):(((g&&g.metric)||'').split(' ')[0]||'—')); add('water','Ус',`${Math.round(ST.waterLevel*100)}%`);
  add('feed','Өвс',`${ST.hayDays} хоног`); add('fence','Хашаа',ST.fenceFault?'Тасарсан':(ST.fenceKv!=null?ST.fenceKv.toFixed(1)+' кВ':'8.2 кВ'));
  add('registry','Бүртгэлтэй',ST.herd!=null?ST.herd.toLocaleString('ru-RU'):'1 284'); add('camera','Камер',ST.wolf?'Чоно':(((MODULES.find(x=>x.id==='camera')||{}).metric)||'3/3').split(' ')[0]);
  return out.slice(0,4); }
function renderHome(list){ const now=hhmm(new Date());
  let head=hwrap.querySelector('.hhead,.hcalm');
  if(!list.length){ if(!hwrap.querySelector('.hcalm')) hwrap.innerHTML=`<article class="hcalm ic5 okc"><div class="txt"><p class="when">Хэвийн</p><h3></h3><p class="sub"></p><div class="act"><button class="pri" data-land>Хяналтын самбар</button></div></div><dl class="vit"></dl></article>`;
    const gpsOn=isOn('gps');
    hwrap.querySelector('.hcalm h3').textContent=gpsOn?'Бүх мал хашаандаа':'Мал, ус, өвс хэвийн';
    hwrap.querySelector('.hcalm .sub').textContent=`${gpsOn?'Ус, өвс, хашаа хэвийн · ':''}${now}-д шалгасан`;
    hwrap.querySelector('.hcalm .vit').innerHTML=homeVitals().map(([l,v])=>`<div><dt>${l}</dt><dd>${v}</dd></div>`).join('');
    return; }
  if(!hwrap.querySelector('.hhead')){ hwrap.innerHTML=`<div class="hhead"><div><p class="hk"></p><h1></h1></div><button class="hgo" data-land>Хяналтын самбар ${ARROW}</button></div>`; hwrap.appendChild(istack); }
  hwrap.querySelector('.hhead h1').textContent=list.length===1?'1 асуудал':`${list.length} асуудал`;
  hwrap.querySelector('.hhead .hk').textContent=`Хамгийн яаралтай нь эхэнд · ${now}`; }
{ const _rs=renderStack; renderStack=function(){ _rs(); renderHome(rankedIssues()); homeVis(); }; }
{ const _iv=istackVis; istackVis=function(){ _iv(); istack.hidden=false; homeVis(); }; }
[document.body,modwrap].forEach(el=>new MutationObserver(homeVis).observe(el,{attributes:true,attributeFilter:['class']}));
[settingsEl,profileEl,storeEl].forEach(el=>new MutationObserver(homeVis).observe(el,{attributes:true,attributeFilter:['hidden']}));
/* rail: Нүүр + 3D газар; Самбар is merged into the land */
railEl.querySelector('.ri[data-k="map"]').insertAdjacentHTML('beforebegin',`<button class="ri" data-k="home" aria-label="Нүүр" data-tip="Нүүр"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"/></svg></button>`);
{ const m=railEl.querySelector('.ri[data-k="map"]'); m.dataset.tip='Хяналтын самбар'; m.setAttribute('aria-label','Хяналтын самбар'); }
railEl.addEventListener('click',e=>{ const b=e.target.closest('.ri'); if(!b) return;
  if(b.dataset.k==='home'){ e.stopImmediatePropagation(); goHome(); }
  else if(b.dataset.k==='map'){ view='land'; homeVis(); }
  else if(b.dataset.k==='grid'){ e.stopImmediatePropagation(); goLand(); } },true);
{ const _ra=railActive; railActive=function(){ const k=_ra(); return k==='map'&&view==='home'?'home':k==='grid'?'map':k; }; }
AB_NAME.home='Нүүр'; AB_NAME.map='Хяналтын самбар';
countsEl.addEventListener('click',e=>{ if(rankedIssues().length){ e.stopPropagation(); goHome(); } },true);

/* land = dashboard: each owned plot carries its key number as a raised 3D figure */
const MET_POS={water:[0.95,1.25,0.85],fence:[0.95,1.05,0.95],camera:[0.95,1.05,0.95],feed:[-0.55,1.15,0.95],gps:[0.95,0.95,0.95],registry:[-0.2,0.95,1.05],gate:[0.95,1.0,0.95],env:[0.95,1.0,0.95],drone:[0.95,1.0,0.95]};
function metFor(m){ const i=m.info||{};
  switch(m.id){ case 'water': return [`${Math.round(ST.waterLevel*100)}%`,'Усны сав'];
    case 'fence': return [ST.fenceFault?'0 кВ':'8.2 кВ','Хашаа'];
    case 'camera': return [ST.wolf?'Чоно':'3/3','Камер'];
    case 'feed': return [`${ST.hayDays} хоног`,'Өвс'];
    case 'gps': return [(m.metric||'').split(' ')[0]||'—','Хашаанд'];
    case 'registry': return ['1 284','Толгой мал'];
    case 'env': return ['−2°','Хашаанд'];
    case 'drone': return ['96%','Дрон'];
    case 'gate': return [m.metric||'Хаалттай','Хаалга']; }
  return [m.metric||'',m.name]; }
const MET_COL={ok:['#FFFFFF','#1E3326'],warn:['#F7E8C4','#7A5205'],alarm:['#F6DCD6','#8E1E15'],off:['#FFFFFF','#1E3326']};
function drawMet(t){ const m=t.mod, [big,small]=metFor(m), key=big+'|'+small+'|'+m.status; if(t.met.key===key) return; t.met.key=key;
  const {cv,ctx}=t.met, W=cv.width, H=cv.height, [face,depth]=MET_COL[m.status]||MET_COL.ok; ctx.clearRect(0,0,W,H);
  let fs=150; ctx.font=`800 ${fs}px "Golos Text",sans-serif`; while(ctx.measureText(big).width>W-60&&fs>60){ fs-=8; ctx.font=`800 ${fs}px "Golos Text",sans-serif`; }
  ctx.textAlign='center'; ctx.textBaseline='alphabetic'; const x=W/2, y=200;
  ctx.fillStyle=depth; for(let d=14;d>0;d--) ctx.fillText(big,x+d*0.55,y+d);               // extruded side
  ctx.lineJoin='round'; ctx.lineWidth=6; ctx.strokeStyle=depth; ctx.strokeText(big,x,y); ctx.fillStyle=face; ctx.fillText(big,x,y); // face
  ctx.font='700 60px "Golos Text",sans-serif'; ctx.lineWidth=12; ctx.strokeStyle='rgba(20,32,24,.85)'; ctx.strokeText(small,x,y+78); ctx.fillStyle='#FFFFFF'; ctx.fillText(small,x,y+78);
  t.met.tex.needsUpdate=true; }
function makeMet(t){ const cv=document.createElement('canvas'); cv.width=640; cv.height=300; const ctx=cv.getContext('2d');
  const tex=new THREE.CanvasTexture(cv); tex.encoding=THREE.sRGBEncoding; tex.anisotropy=4;
  const spr=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:false})); spr.scale.set(1.75,0.82,1); spr.renderOrder=20;
  const p=MET_POS[t.mod.id]||[0.95,1,0.95]; spr.position.set(p[0],p[1],p[2]); t.group.add(spr); t.met={cv,ctx,tex,spr,key:''}; }
Object.values(tiles).forEach(makeMet);
function drawMets(){ Object.values(tiles).forEach(t=>{ if(isOn(t.mod.id)) drawMet(t); }); }
if(document.fonts&&document.fonts.ready) document.fonts.ready.then(()=>{ Object.values(tiles).forEach(t=>t.met.key=''); drawMets(); });
{ const _r=refresh; refresh=function(){ _r(); drawMets(); }; }

/* ===== v7: solid block numerals standing on each plot (replaces the flat sprites) ===== */
/* glyphs on a 6×10 grid, chamfered like cut wooden block numbers; [outer, ...holes] per part */
const GL={
 '0':{w:6,p:[[[1,0],[5,0],[6,1],[6,9],[5,10],[1,10],[0,9],[0,1]],[[2,2],[4,2],[4,8],[2,8]]]},
 '1':{w:5,p:[[[1,0],[5,0],[5,2],[4,2],[4,10],[2,10],[0.4,8.4],[1.6,7.4],[2,7.8],[2,2],[1,2]]]},
 '2':{w:6,p:[[[0,0],[6,0],[6,2],[2.6,2],[6,5.4],[6,9],[5,10],[1,10],[0,9],[0,7.5],[2,7.5],[2,8],[4,8],[4,6.2],[0,2.2]]]},
 '3':{w:6,p:[[[1,0],[5,0],[6,1],[6,4.4],[5.4,5],[6,5.6],[6,9],[5,10],[1,10],[0,9],[0,7.5],[2,7.5],[2,8],[4,8],[4,6],[2,6],[2,4],[4,4],[4,2],[2,2],[2,2.5],[0,2.5],[0,1]]]},
 '4':{w:6,p:[[[3.6,0],[5.6,0],[5.6,2.4],[6,2.4],[6,4.4],[5.6,4.4],[5.6,10],[3.6,10],[3.6,4.4],[2,4.4],[2,10],[0,10],[0,2.4],[3.6,2.4]]]},
 '5':{w:6,p:[[[1,0],[5,0],[6,1],[6,5],[5,6],[2,6],[2,8],[6,8],[6,10],[0,10],[0,4],[4,4],[4,2],[2,2],[2,2.5],[0,2.5],[0,1]]]},
 '6':{w:6,p:[[[1,0],[5,0],[6,1],[6,5],[5,6],[2,6],[2,8],[5.6,8],[5.6,10],[1,10],[0,9],[0,1]],[[2,2],[4,2],[4,4],[2,4]]]},
 '7':{w:6,p:[[[1.4,0],[3.4,0],[6,8],[6,10],[0,10],[0,8],[4,8]]]},
 '8':{w:6,p:[[[1,0],[5,0],[6,1],[6,4.4],[5.4,5],[6,5.6],[6,9],[5,10],[1,10],[0,9],[0,5.6],[0.6,5],[0,4.4],[0,1]],[[2,2],[4,2],[4,4],[2,4]],[[2,6],[4,6],[4,8],[2,8]]]},
 '9':{w:6,p:[[[0.4,0],[5,0],[6,1],[6,9],[5,10],[1,10],[0,9],[0,5],[1,4],[4,4],[4,2],[0.4,2]],[[2,6],[4,6],[4,8],[2,8]]]},
 '%':{w:7,p:[[[0,7],[2.6,7],[2.6,10],[0,10]],[[4.4,0],[7,0],[7,3],[4.4,3]],[[0.6,0],[2.6,0],[6.4,10],[4.4,10]]]},
 '/':{w:5,p:[[[0,0],[2,0],[5,10],[3,10]]]},
 '.':{w:2,p:[[[0,0],[2,0],[2,2],[0,2]]]},
 '−':{w:4,p:[[[0,4],[4,4],[4,6],[0,6]]]},
 '°':{w:3.4,p:[[[0,6.6],[3.4,6.6],[3.4,10],[0,10]],[[1.1,7.7],[2.3,7.7],[2.3,8.9],[1.1,8.9]]]},
 ' ':{w:1.6,p:[]}};
const GAP=0.9;
const HOLED='0689°';
function numShapes(str){ const shapes=[], V=(x0,[a,b])=>new THREE.Vector2(a+x0,b); let x=0;
  [...str].forEach((ch,i)=>{ const g=GL[ch]; if(!g) return; if(i) x+=GAP; const x0=x;
    if(HOLED.includes(ch)){ const sh=new THREE.Shape(g.p[0].map(p=>V(x0,p))); g.p.slice(1).forEach(h=>sh.holes.push(new THREE.Path(h.map(p=>V(x0,p))))); shapes.push(sh); }
    else g.p.forEach(part=>shapes.push(new THREE.Shape(part.map(p=>V(x0,p)))));
    x+=g.w; });
  return {shapes,w:x}; }
/* front face light and slightly self-lit (reads at night too), sides a shade darker, like painted block letters */
const numMats=(face,side)=>[mat(face,{roughness:0.55,emissive:C(face),emissiveIntensity:0.32}),mat(side,{roughness:0.7})];
const NUM_MAT={ok:numMats('#1F5A43','#123526'),warn:numMats('#F2D08A','#B88A2E'),alarm:numMats('#E98A7D','#A8463A')}; NUM_MAT.off=NUM_MAT.ok;
/* where each number stands: an open patch of ground on its plot, local coords */
const NUM_AT={water:[1.0,-0.75],fence:[0.15,0.3],camera:[0.55,0.75],feed:[-0.85,0.95],gps:[1.2,1.2],registry:[0.15,1.0],gate:[0.75,0.75],env:[0.75,0.75],drone:[0.75,0.75]};
function numFor(m){ switch(m.id){
  case 'water': return [`${Math.round(ST.waterLevel*100)}%`,'Усны сав'];
  case 'fence': return [ST.fenceFault?'0':'8.2','кВ · Хашаа'];
  case 'camera': return [ST.wolf?'1':'3/3',ST.wolf?'чоно · Камер':'Камер'];
  case 'feed': return [`${ST.hayDays}`,'хоног · Өвс'];
  case 'gps': return ['','Малын байршил'];  /* the plot already shows where the herd is; no number needed */
  case 'registry': return ['','толгой мал'];
  case 'env': return ['−2°','Хашааны хэм'];
  case 'drone': return ['96%','Дрон цэнэг'];
  case 'gate': return ['',m.metric||'Хаалттай']; }
  return ['',m.name]; }
function plaqueTex(text){ const c=document.createElement('canvas'); c.width=512; c.height=112; const x=c.getContext('2d');
  x.font='700 60px "Golos Text",sans-serif'; const w=Math.min(500,x.measureText(text).width+56);
  x.fillStyle='rgba(243,239,230,.94)'; const r=22, L=(512-w)/2; x.beginPath(); x.moveTo(L+r,8); x.arcTo(L+w,8,L+w,104,r); x.arcTo(L+w,104,L,104,r); x.arcTo(L,104,L,8,r); x.arcTo(L,8,L+w,8,r); x.fill();
  x.fillStyle='#1E3326'; x.textAlign='center'; x.textBaseline='middle'; x.fillText(text,256,60);
  const t=new THREE.CanvasTexture(c); t.encoding=THREE.sRGBEncoding; t.anisotropy=8; return t; }
function buildNum(t){ const m=t.mod, [n,lab]=numFor(m), key=n+'|'+lab+'|'+m.status; if(t.num&&t.num.key===key) return;
  if(!t.num){ const h=new THREE.Group(); h.rotation.y=Math.PI/4; const at=NUM_AT[m.id]||[0.7,0.7]; h.position.set(at[0],0,at[1]); t.group.add(h);
    const pl=new THREE.Mesh(new THREE.PlaneGeometry(1.5,0.33),new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,depthTest:false})); pl.rotation.x=-Math.PI/2; pl.position.set(0,0.012,0.4); pl.renderOrder=15; h.add(pl);
    t.num={h,pl,mesh:null,key:''}; }
  t.num.key=key;
  if(t.num.mesh){ t.num.h.remove(t.num.mesh); t.num.mesh.geometry.dispose(); t.num.mesh=null; }
  if(n){ const {shapes,w}=numShapes(n), sc=Math.min(0.062,1.5/w);
    const g=new THREE.ExtrudeGeometry(shapes,{depth:2.2,bevelEnabled:true,bevelThickness:0.32,bevelSize:0.32,bevelSegments:1,curveSegments:1});
    g.translate(-w/2,0.32,-1.1); g.scale(sc,sc,sc);
    const me=new THREE.Mesh(g,NUM_MAT[m.status]||NUM_MAT.ok); me.castShadow=true; me.receiveShadow=true; t.num.h.add(me); t.num.mesh=me; }
  if(t.num.pl.material.map) t.num.pl.material.map.dispose(); t.num.pl.material.map=plaqueTex(lab); t.num.pl.material.needsUpdate=true;
  t.num.pl.position.z=n?0.4:0; }
Object.values(tiles).forEach(t=>{ if(t.met){ t.met.spr.visible=false; } });
drawMets=function(){ Object.values(tiles).forEach(t=>{ if(t.met) t.met.spr.visible=false; if(isOn(t.mod.id)) buildNum(t); }); };
if(document.fonts&&document.fonts.ready) document.fonts.ready.then(()=>{ Object.values(tiles).forEach(t=>{ if(t.num) t.num.key=''; }); drawMets(); });

/* ===== v8: crisp number labels, live camera (right) + live map (bottom) on the land ===== */
/* numbers + floating UI live on layer 1: the main view sees them, the CCTV feed does not */
camera.layers.enable(1); ray.layers.enable(1);
const numLabs=document.createElement('div'); numLabs.className='numlabs'; document.body.appendChild(numLabs);
{ const _b=buildNum; buildNum=function(t){ const had=t.num&&t.num.key; _b(t); const n=t.num; if(!n) return;
    n.pl.visible=false; if(n.mesh) n.mesh.layers.set(1);
    if(!n.lab){ n.lab=document.createElement('span'); numLabs.appendChild(n.lab); }
    const [, lab]=numFor(t.mod); n.lab.textContent=lab; n.lab.className='numlab '+t.mod.status; }; }
Object.values(tiles).forEach(t=>{ t.icon.layers.set(1); if(t.num) t.num.key=''; });
if(aiBubble) aiBubble.group.traverse(o=>o.layers.set(1));
const _lv=new THREE.Vector3();
function placeLabs(){ if(!document.body.classList.contains('live')) return;
  Object.values(tiles).forEach(t=>{ const n=t.num; if(!n||!n.lab) return; const on=t.group.visible&&isOn(t.mod.id); n.lab.style.opacity=on?'1':'0'; if(!on) return;
    n.pl.getWorldPosition(_lv); _lv.project(camera); n.lab.style.transform=`translate(${((_lv.x+1)/2*innerWidth).toFixed(1)}px,${((1-_lv.y)/2*innerHeight).toFixed(1)}px) translate(-50%,-50%)`; }); }

/* ---- live camera: a second view of the same scene from the camera posts ---- */
const lcamCard=document.createElement('section'); lcamCard.className='lv lvcam'; lcamCard.setAttribute('aria-label','Шууд камер');
lcamCard.innerHTML=`<div class="lv-h"><span class="lv-live"><i></i>ШУУД</span><b id="camName">Камер 1</b><small id="camWhere"></small><span class="sp"></span><button class="fs" data-camopen>Нээх ›</button></div>
  <div class="cam-tabs" role="group" aria-label="Камер сонгох"><button data-cam="0" aria-pressed="true">Камер 1</button><button data-cam="1" aria-pressed="false">Камер 2</button><button data-cam="2" aria-pressed="false">Камер 3</button></div>
  <div class="cam-v" id="lcamV"><canvas id="lcamCv"></canvas><div class="cam-o"><span class="o-tl" id="camTs"></span><span class="o-tr">REC ●</span><span class="o-bl" id="camRes">1080p · 25fps</span><span class="det">Чоно илэрлээ · 120 м</span></div></div>`;
document.body.appendChild(lcamCard);
const LCAMS=[{n:'Камер 1',w:'Хашааны баруун тал',tile:'camera',from:[-0.15,1.7,-0.15],at:[1.5,0.25,1.3],fov:62},
  {n:'Камер 2',w:'Усны сав',tile:'water',from:[1.7,1.5,1.7],at:[-0.45,0.7,-0.35],fov:50},
  {n:'Камер 3',w:'Өвөлжөө, ерөнхий',tile:'registry',from:[2.6,3.2,2.6],at:[-1.2,0,-1.2],fov:62}];
let lcamIx=0, lcamR=null, lcamLast=0;
const lcamCv=document.getElementById('lcamCv'), lcamV=document.getElementById('lcamV'), lfeedCam=new THREE.PerspectiveCamera(58,16/10,0.05,80);
try{ lcamR=new THREE.WebGLRenderer({canvas:lcamCv,antialias:true}); lcamR.outputEncoding=THREE.sRGBEncoding; lcamR.shadowMap.enabled=true; lcamR.shadowMap.type=THREE.PCFSoftShadowMap; lcamR.setPixelRatio(Math.min(2,devicePixelRatio)); }catch(_){ lcamR=null; }
function lcamSel(i){ lcamIx=i; lcamCard.querySelectorAll('[data-cam]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.cam===i)));
  document.getElementById('camName').textContent=LCAMS[i].n; document.getElementById('camWhere').textContent=LCAMS[i].w; lcamLast=0; }
lcamCard.addEventListener('click',e=>{ const b=e.target.closest('[data-cam]'); if(b) lcamSel(+b.dataset.cam); if(e.target.closest('[data-camopen]')) openOr(isOn('camera')?'camera':LCAMS[lcamIx].tile,null); });
lcamSel(0);
scene.traverse(o=>{ const m=o.material; if(o.isMesh&&m&&m.type==='MeshBasicMaterial'&&m.transparent&&m.depthWrite===false) o.layers.set(1); });
sky.traverse(o=>o.layers.set(1)); scene.traverse(o=>{ if(o.isSprite) o.layers.set(1); });
const _a=new THREE.Vector3(), _b2=new THREE.Vector3();
function lrenderFeed(now){ if(!lcamR||now-lcamLast<110) return; lcamLast=now;
  const c=LCAMS[lcamIx], t=tiles[c.tile]&&tiles[c.tile].group.visible?tiles[c.tile]:tiles.registry; if(!t) return;
  const w=lcamCv.clientWidth, h=lcamCv.clientHeight; if(!w||!h) return;
  if(lcamCv.width!==Math.round(w*lcamR.getPixelRatio())) lcamR.setSize(w,h,false);
  lfeedCam.aspect=w/h; lfeedCam.fov=c.fov; lfeedCam.updateProjectionMatrix();
  t.group.localToWorld(_a.set(...c.from)); t.group.localToWorld(_b2.set(...c.at));
  const sway=Math.sin(now/2600)*0.05; lfeedCam.position.copy(_a); _b2.x+=sway; _b2.z-=sway; lfeedCam.lookAt(_b2);
  lcamR.setClearColor(document.documentElement.dataset.theme==='dark'?0x0B1220:0xCFDDE2,1);
  lcamR.render(scene,lfeedCam);
  lcamV.classList.toggle('ir',document.documentElement.dataset.theme==='dark'); lcamV.classList.toggle('wolf',!!ST.wolf&&lcamIx===0);
  const d=new Date(); document.getElementById('camTs').textContent=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')} ${hhmm(d)}:${String(d.getSeconds()).padStart(2,'0')}`; }

/* ---- live map: real satellite imagery around the winter camp, collars moving ---- */
const mapCard=document.createElement('section'); mapCard.className='lv lvmap'; mapCard.setAttribute('aria-label','Малын байршил, газрын зураг');
mapCard.innerHTML=`<div id="lvMap"></div><div class="lv-h"><span class="lv-live"><i></i>ШУУД</span><b>Малын байршил</b><small id="mapCnt"></small></div><div class="lg" id="mapLg"></div>`;
document.body.appendChild(mapCard);
const CAMP=[45.3721,100.5964];  // Жинст, Баянхонгор (жишээ өвөлжөө)
const HERDS=[{n:'Хонь',c:'#F3EFE6',k:150,o:[0.0010,-0.0060]},{n:'Ямаа',c:'#D9B26A',k:90,o:[-0.0012,-0.0020]},{n:'Үхэр',c:'#A0623E',k:42,o:[0.0008,0.0035]},{n:'Адуу',c:'#5B4636',k:30,o:[-0.0010,0.0075]}];
const PASTURE=[[0.013,-0.017],[0.016,0.002],[0.010,0.015],[-0.006,0.017],[-0.016,0.008],[-0.015,-0.012],[-0.002,-0.019]].map(([a,b])=>[CAMP[0]+a,CAMP[1]+b]);
let lmap=null, dots=[], herdC=[], fenceL=null, HLMAP_REAL=null; // HLMAP_REAL: the platform draws the farm's collars instead (bridge)
function inPoly(p,poly){ let c=false; for(let i=0,j=poly.length-1;i<poly.length;j=i++){ const [yi,xi]=poly[i],[yj,xj]=poly[j]; if(((yi>p[0])!==(yj>p[0]))&&(p[1]<(xj-xi)*(p[0]-yi)/(yj-yi)+xi)) c=!c; } return c; }
function initMap(){ if(lmap) return; const el=document.getElementById('lvMap'); if(HLMAP_REAL&&typeof L!=='undefined'){ HLMAP_REAL(el); return; }
  if(typeof L==='undefined'){ el.innerHTML='<div class="nomap">Газрын зураг ачаалахад интернет хэрэгтэй</div>'; return; }
  lmap=L.map(el,{zoomControl:false,attributionControl:true,preferCanvas:true,scrollWheelZoom:true}).setView([CAMP[0]-0.002,CAMP[1]-0.001],15);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:18,attribution:'Esri, Maxar'}).addTo(lmap);
  fenceL=L.polygon(PASTURE,{color:'#F2C94C',weight:2,dashArray:'6 5',fillColor:'#F2C94C',fillOpacity:0.06}).addTo(lmap);
  L.circleMarker(CAMP,{radius:7,color:'#fff',weight:2,fillColor:'#2F6B3F',fillOpacity:1}).addTo(lmap).bindTooltip('Өвөлжөө, хашаа',{direction:'top'});
  L.circleMarker([CAMP[0]+0.0012,CAMP[1]+0.0022],{radius:5,color:'#fff',weight:2,fillColor:'#3C97CF',fillOpacity:1}).addTo(lmap).bindTooltip('Худаг, усны сав',{direction:'top'});
  const rnd=()=>Math.random()-0.5;
  HERDS.forEach((h,hi)=>{ const c={lat:CAMP[0]+h.o[0],lng:CAMP[1]+h.o[1],hl:CAMP[0]+h.o[0],hg:CAMP[1]+h.o[1],vx:rnd()*2e-5,vy:rnd()*2e-5}; herdC.push(c);
    for(let i=0;i<h.k;i++){ const lat=c.lat+rnd()*0.0011, lng=c.lng+rnd()*0.0018;
      const mk=L.circleMarker([lat,lng],{radius:hi>=2?4:3,color:'rgba(0,0,0,.55)',weight:1,fillColor:h.c,fillOpacity:1}).addTo(lmap);
      mk.bindPopup(()=>`<b>${h.n} #${String(1000+hi*300+i)}</b><br>${h.n==='Хонь'||h.n==='Ямаа'?'Хүзүүвч':'GPS хүзүүвч'} · ${hhmm(new Date())}`);
      dots.push({mk,hi,lat,lng}); } });
  lmap.fitBounds(L.latLngBounds(dots.map(d=>[d.lat,d.lng])).pad(0.1)); setTimeout(()=>lmap.fitBounds(L.latLngBounds(dots.map(d=>[d.lat,d.lng])).pad(0.1)),120);
  document.getElementById('mapLg').innerHTML=HERDS.map(h=>`<span><i style="background:${h.c}"></i>${h.n} ${h.k}</span>`).join('');
  document.getElementById('mapCnt').textContent=`${dots.length}/${dots.length} хашаанд`; }
function stepMap(){ if(!lmap||!document.body.classList.contains('live')) return;
  herdC.forEach(c=>{ c.vx+=(Math.random()-0.5)*4e-6+(c.hg-c.lng)*0.01; c.vy+=(Math.random()-0.5)*3e-6+(c.hl-c.lat)*0.01; c.vx*=0.94; c.vy*=0.94;
    const nl=c.lat+c.vy, ng=c.lng+c.vx; if(inPoly([nl,ng],PASTURE)){ c.lat=nl; c.lng=ng; } else { c.vx*=-1; c.vy*=-1; } });
  dots.forEach(d=>{ const c=herdC[d.hi]; d.lat+=(c.lat-d.lat)*0.02+(Math.random()-0.5)*6e-5; d.lng+=(c.lng-d.lng)*0.02+(Math.random()-0.5)*8e-5; d.mk.setLatLng([d.lat,d.lng]); });
  if(fenceL) fenceL.setStyle(ST.fenceFault?{color:'#E0463A',dashArray:null,weight:2.5}:{color:'#F2C94C',dashArray:'6 5',weight:2}); }
setInterval(stepMap,1000);
if(typeof L==='undefined'){ const lc=document.createElement('link'); lc.rel='stylesheet'; lc.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(lc);
  const ls=document.createElement('script'); ls.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; ls.onload=()=>{ if(document.body.classList.contains('live')){ initMap(); lmap&&lmap.invalidateSize(); } }; ls.onerror=()=>initMap(); document.head.appendChild(ls); }

/* ---- show both only on the land view; the land shrinks into the space left over ---- */
function liveOn(){ return view==='land'&&!modOpen&&settingsEl.hidden&&profileEl.hidden&&storeEl.hidden&&!document.body.classList.contains('grid'); }
function liveVis(){ const on=liveOn(), was=document.body.classList.contains('live'); if(on===was) return;
  document.body.classList.toggle('live',on); resize(); if(on) requestAnimationFrame(mapUnderCam); if(on){ initMap(); setTimeout(()=>lmap&&lmap.invalidateSize(),60); } }
{ const _h=homeVis; homeVis=function(){ _h(); liveVis(); }; }
function mapUnderCam(){ if(isNarrow()){ mapCard.style.top=''; return; } const r=lcamCard.getBoundingClientRect(); if(r.height){ const t=(r.bottom+12)+'px'; if(mapCard.style.top!==t){ mapCard.style.top=t; lmap&&lmap.invalidateSize(); } } }
addEventListener('resize',mapUnderCam); setInterval(()=>{ if(document.body.classList.contains('live')) mapUnderCam(); },1500);
const liveRes=()=>{ if(!document.body.classList.contains('live')) return {r:0,b:0}; if(isNarrow()) return {r:0,b:mapCard.offsetHeight+84+10};
  return {r:lcamCard.offsetWidth+32, b:0}; };
{ const _rz=resize; resize=function(){ _rz(); const {r,b}=liveRes(); if(!r&&!b) return; const W=innerWidth,H=innerHeight,top=abH();
    const f=isNarrow()?Math.max(1,(H-top)/Math.max(160,H-top-b)):Math.max((W-railW())/Math.max(200,W-railW()-r),(H-top-56)/Math.max(160,H-top-b));
    const g=isNarrow()?Math.min(2.2,f):Math.max(0.8,Math.min(2.2,f)*0.78); camera.userData.halfW*=g; camera.userData.halfH*=g; }; }
(function liveLoop(now){ if(document.body.classList.contains('live')&&!modOpen){ placeLabs(); lrenderFeed(now); } requestAnimationFrame(liveLoop); })(0);

addEventListener('resize',()=>resize());
{ const _rh=renderHome; renderHome=function(list){ _rh(list); if(ST.offline&&!list.length){ const h=hwrap.querySelector('.hcalm'); if(h){
    const t=h.querySelector('h1,h3'), sub=h.querySelector('.hs,.sub'), w=h.querySelector('.when');
    if(w) w.textContent=ST.neverSeen?'Төхөөрөмжгүй':'Холболтгүй';
    if(t) t.textContent=ST.neverSeen?'Төхөөрөмж холбогдоогүй':'Холболт тасарсан';
    if(sub) sub.textContent=ST.neverSeen?'Хот айлын gateway-г Тохиргоо → Төхөөрөмж хэсгээс холбоно уу. Мэдрэгчийн утга түүний дараа гарна.':`Starlink-ийн тэжээл, антенн дээрх цасыг шалгана уу. Өгөгдөл ${offAgo()} минутын өмнөх.`; } } }; }

/* ===== v9: Туслах card at the bottom of the right column ===== */
const aiCard=document.createElement('button'); aiCard.type='button'; aiCard.className='lv lvai'; aiCard.setAttribute('aria-label','Туслах нээх');
aiCard.innerHTML=`<span class="ai-h"><span class="ai-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01"/></svg></span><b>Туслах</b><small id="aiSt"></small></span>
  <p class="ai-n" id="aiNote"></p><span class="ai-q">Туслахаас асуух…</span>`;
document.body.appendChild(aiCard);
aiCard.addEventListener('click',()=>{ if(selected!=='ai') select('ai'); });
function aiText(){ const n=activeAlerts().length;
  document.getElementById('aiSt').textContent=n?`${n} зөвлөгөө`:'Хэвийн';
  document.getElementById('aiNote').textContent=n?'Асуудлуудыг хооронд нь холбож юу хийхийг зөвлөнө.':ST.neverSeen?'Төхөөрөмж холбогдоогүй тул мэдрэгчийн өгөгдөл алга. Gateway-г холбосны дараа зөвлөгөө өгнө.':`Анхаарах зүйл алга. Ус ${Math.round(ST.waterLevel*100)}%, өвс ${ST.hayDays} хоног.`; }
let mapBaseH=0;
function aiUnderMap(){ if(!document.body.classList.contains('live')) return;
  if(isNarrow()){ aiCard.style.top=''; return; }   /* phone: height follows the camera card (v11) */
  mapUnderCam(); const mr=mapCard.getBoundingClientRect(); if(!mr.height) return;
  if(!mapCard.style.height) mapBaseH=mr.height;
  const room=innerHeight-16-12-aiCard.offsetHeight-mr.top, h=Math.max(140,Math.min(mapBaseH,room)), hs=h<mapBaseH?h+'px':'';
  if(mapCard.style.height!==hs){ mapCard.style.height=hs; lmap&&lmap.invalidateSize(); }
  aiCard.style.top=(mr.top+h+12)+'px'; }
addEventListener('resize',()=>{ if(!isNarrow()) mapCard.style.height=''; aiUnderMap(); }); setInterval(aiUnderMap,1500);
{ const _lv2=liveVis; liveVis=function(){ _lv2(); requestAnimationFrame(aiUnderMap); }; }
{ const _r=refresh; refresh=function(){ _r(); aiText(); }; }

/* ===== v9: herd by species: a ring on the ground around the QR tag post ===== */
const HERD_SP=[['Ямаа',356,'#D9A23A'],['Үхэр',74,'#A0623E'],['Адуу',42,'#4F6FA8'],['Хонь',812,'#3F8F5A']];
const HERD_TOTAL=HERD_SP.reduce((a,x)=>a+x[1],0);
const regT=tiles.registry, regTag=regT.content.children[0]; regTag.position.set(-0.25,0,-0.25);
{ const ring=new THREE.Group(); ring.position.set(-0.25,0.0,-0.25); regT.content.add(ring);
  const RO=0.86, RI=0.6, small=HERD_TOTAL-HERD_SP[3][1];
  let a=-Math.PI/4-(small/HERD_TOTAL)*Math.PI;           // the three small herds face the viewer
  HERD_SP.forEach(([,k,col])=>{ const da=k/HERD_TOTAL*Math.PI*2, g=0.035, a0=a+g, a1=a+da-g; a+=da;
    const sh=new THREE.Shape(); sh.absarc(0,0,RO,a0,a1,false); sh.absarc(0,0,RI,a1,a0,true);
    const geo=new THREE.ExtrudeGeometry(sh,{depth:0.09,bevelEnabled:true,bevelThickness:0.02,bevelSize:0.015,bevelSegments:1,curveSegments:24});
    const m=new THREE.Mesh(geo,mat(col,{roughness:0.6})); m.rotation.x=-Math.PI/2; m.position.y=0.005; m.castShadow=true; m.receiveShadow=true; ring.add(m); }); }

/* ===== v9: the right-hand live camera and map open their module page on click ===== */
function cardOpens(card,id,skip){ let down=null;
  card.classList.add('lvlink'); card.setAttribute('role','link'); card.tabIndex=0;
  card.addEventListener('pointerdown',e=>{ down=[e.clientX,e.clientY]; });
  const go=()=>{ const m=typeof id==='function'?id():id; if(m) openOr(m,card); };
  card.addEventListener('click',e=>{ if(skip&&e.target.closest(skip)) return;
    if(down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])>6) return;   // a drag on the map is not a click
    go(); });
  card.addEventListener('keydown',e=>{ if((e.key==='Enter'||e.key===' ')&&e.target===card){ e.preventDefault(); go(); } }); }
cardOpens(lcamCard,()=>isOn('camera')?'camera':LCAMS[lcamIx].tile,'[data-cam],[data-camopen]');
cardOpens(mapCard,'gps');

/* ===== v10: ranked issue catalog: several red/yellow issues per module, all testable from Туршилт ===== */
/* w = urgency (higher comes first). legacy entries reuse the original state in ST */
const ISS=[
 {id:'camera',mod:'camera',lv:'alarm',w:95,legacy:1,dk:'wolf',t:'Камерт чоно илэрлээ',on:()=>ST.wolf},
 {id:'c_human',mod:'camera',lv:'alarm',w:92,t:'Шөнө камерт хүн илэрлээ',sub:'Камер 1, хашааны баруун тал, 02:14',act:['Дохио асаах','Гэрэл, дуут дохио асаалаа'],hint:'Хулгайн сэжигтэй. Гэрэл, дуут дохиог асааж, бичлэгийг хадгална уу.'},
 {id:'c_off',mod:'camera',lv:'alarm',w:75,t:'Камер 3 салсан',sub:'12 минут дүрс ирээгүй, тэжээл, холболтоо шалгана уу',act:['Батад даалгах','Батад даалгалаа: камер 3-ыг шалгана']},
 {id:'c_lens',mod:'camera',lv:'warn',w:38,t:'Камер 2-ын линз хяруутай',sub:'Дүрс бүдэг, шөнийн илрүүлэлт сул байна'},
 {id:'c_disk',mod:'camera',lv:'warn',w:30,t:'Камер 1-ийн санах ой дүүрэх дөхлөө',sub:'92% дүүрсэн, 6 цагийн дараа бичлэг зогсоно',act:['Хуучныг устгах','7 хоногоос хуучин бичлэгийг цэвэрлэлээ']},
 {id:'fence',mod:'fence',lv:'alarm',w:90,legacy:1,dk:'fence',t:'Цахилгаан хашаа тасарлаа',on:()=>ST.fenceFault},
 {id:'f_short',mod:'fence',lv:'warn',w:55,t:'Хашаанд богино холболт',sub:'Зүүн хэсэгт өвс, цас хүрч хүчдэл 3.1 кВ болж унасан'},
 {id:'f_lowv',mod:'fence',lv:'warn',w:48,t:'Хүчдэл бага, мал айхгүй',sub:'3.6 кВ байна, хонь ямаанд 4–5 кВ хэрэгтэй'},
 {id:'f_batt',mod:'fence',lv:'warn',w:42,t:'Энерджайзерын батерей сул',sub:'18% үлдсэн, нарны хавтан цасанд дарагдсан байж магадгүй'},
 {id:'g_out',mod:'gps',lv:'alarm',w:89,t:'3 үхэр бэлчээрийн хилээс гарлаа',sub:'Хойд хил, өвөлжөөнөөс 2.4 км',act:['Батад даалгах','Батад даалгалаа: үхрийг эргүүлнэ'],hint:'Үхэр хойд хилээр гарсан. Шуурганаас өмнө эргүүлэх хэрэгтэй.'},
 {id:'g_run',mod:'gps',lv:'alarm',w:86,t:'Сүрэг хэвийн бусаар гүйж байна',sub:'Хонин сүрэг 4 минутад 600 м явсан, чоно эсвэл хулгай байж магадгүй'},
 {id:'g_still',mod:'gps',lv:'alarm',w:78,t:'Хонь #1147 3 цаг хөдлөөгүй',sub:'Унасан эсвэл өвчтэй байж магадгүй, баруун жалга'},
 {id:'g_night',mod:'gps',lv:'warn',w:46,t:'Харанхуй болсон, үхэр хашаандаа ороогүй',sub:'74 үхрээс 9 нь гадаа байна'},
 {id:'g_collar',mod:'gps',lv:'warn',w:40,t:'2 хүзүүвчний дохио алга',sub:'Адуу #A07, #A11, сүүлд 5 цагийн өмнө'},
 {id:'w_freeze',mod:'water',lv:'alarm',w:88,t:'Усны хоолой хөлдсөн',sub:'Тэвш рүү ус орохгүй байна, гадаа −18°C',act:['Халаагуур асаах','Хоолойн халаагуурыг асаалаа'],hint:'Хоолой хөлдсөн тул мал усгүй үлдэнэ. Халаагуурыг асааж, тэвшийг шалгуулна уу.'},
 {id:'water',mod:'water',lv:'alarm',w:85,legacy:1,dk:'water',t:'Усны сав хоосорч байна',on:()=>ST.waterLevel*100<TH.wAlarm},
 {id:'w_pump',mod:'water',lv:'alarm',w:80,t:'Насос ажиллахгүй байна',sub:'Асаахад усны түвшин нэмэгдэхгүй байна, тэжээлээ шалгана уу'},
 {id:'water',mod:'water',lv:'warn',w:50,legacy:1,dk:'waterw',t:'Ус удахгүй дуусна',on:()=>ST.waterLevel*100>=TH.wAlarm&&ST.waterLevel*100<TH.wWarn},
 {id:'w_leak',mod:'water',lv:'warn',w:45,t:'Ус хэвийн бусаар хурдан багасч байна',sub:'Сүүлийн 2 цагт 3 дахин их зарцуулсан, гоожиж магадгүй'},
 {id:'w_heat',mod:'water',lv:'warn',w:35,t:'Савны халаагуур унтарсан',sub:'Усны хэм 1°C хүрч буурч байна',act:['Халаагуур асаах','Савны халаагуурыг асаалаа']},
 {id:'r_miss',mod:'registry',lv:'alarm',w:84,t:'Тооллогоор 7 мал дутлаа',sub:'Оройн тооллого: 1 284-өөс 1 277 уншигдсан',act:['Хайлт эхлүүлэх','Дутсан малын сүүлийн байршлыг Батад илгээлээ'],hint:'7 мал дутсан. Сүүлийн GPS байршлаар нь хайлт эхлүүлэхийг санал болгож байна.'},
 {id:'r_stray',mod:'registry',lv:'warn',w:41,t:'Бүртгэлгүй 3 таг уншигдлаа',sub:'Хөрш айлын мал холилдсон байж магадгүй'},
 {id:'r_vacc',mod:'registry',lv:'warn',w:34,t:'Шүлхийн вакцины хугацаа болсон',sub:'812 хонь, 5 хоногийн дотор хийх',act:['Малын эмчид мэдэгдэх','Д.Ганбаатарт мэдэгдлээ']},
 {id:'r_tag',mod:'registry',lv:'warn',w:28,t:'12 малын ээмэг уншигдахгүй байна',sub:'Таг унасан эсвэл гэмтсэн байж магадгүй'},
 {id:'feed',mod:'feed',lv:'alarm',w:70,legacy:1,dk:'hay',t:'Өвс дуусах дөхлөө',on:()=>ST.hayDays<TH.hAlarm},
 {id:'fd_storm',mod:'feed',lv:'warn',w:44,t:'Шуурганаас болж өвс хүргэлт саатна',sub:'Маргааш 14:00-с зам хаагдах эрсдэлтэй'},
 {id:'feed',mod:'feed',lv:'warn',w:40,legacy:1,dk:'hayw',t:'Өвсний нөөц багасаж байна',on:()=>ST.hayDays>=TH.hAlarm&&ST.hayDays<TH.hWarn},
 {id:'fd_spike',mod:'feed',lv:'warn',w:37,t:'Тэжээлийн зарцуулалт огцом өслөө',sub:'Өчигдрөөс 28% их, нөөц 4 хоногоор богиносно'},
 {id:'d_lost',mod:'drone',lv:'alarm',w:87,t:'Дронтой холбоо тасарлаа',sub:'Сүүлд өвөлжөөнөөс 1.8 км, 34% цэнэгтэй байсан'},
 {id:'d_wind',mod:'drone',lv:'warn',w:33,t:'Салхи нислэгт тохиромжгүй',sub:'14 м/с, нислэгийг хойшлуулсан'},
 {id:'gt_open',mod:'gate',lv:'alarm',w:83,t:'Шөнө хаалга онгорхой байна',sub:'Хойд хаалга 40 минут онгорхой',act:['Хаалга хаах','Хойд хаалгыг хаалаа']},
 {id:'gt_jam',mod:'gate',lv:'warn',w:43,t:'Хаалга гацсан',sub:'Мотор ажиллахгүй, гараар хаана уу'},
 {id:'e_cold',mod:'env',lv:'alarm',w:82,t:'Хашаанд хэт хүйтэн',sub:'−17°C, хурга, ишигт аюултай'},
 {id:'e_gas',mod:'env',lv:'warn',w:39,t:'Хашаанд аммиак ихэссэн',sub:'28 ppm, бууц цэвэрлэх хэрэгтэй'},
 {id:'e_humid',mod:'env',lv:'warn',w:36,t:'Хашааны чийг өндөр',sub:'86%, агааржуулалт хэрэгтэй'}];
ST.iss={}; ST.issAck={}; ST.issSince={};
const LV_N={alarm:2,warn:1,ok:0,off:-1};
const issOn=x=>isOn(x.mod)&&(x.legacy?!!x.on():!!ST.iss[x.id]);
function legacySub(x){ const h=waterHours();
  if(x.mod==='water') return x.lv==='alarm'?`Малд ${fmtDur(h)} хүрэх ус үлдлээ, ${untilTx(h)} гэхэд дуусна`:`${untilTx(h)} гэхэд дуусна, одоо ${Math.round(ST.waterLevel*100)}%`;
  if(x.mod==='fence') return `${FENCE_PLACE}, тэр хэсэгт гүйдэл алга`;
  if(x.mod==='camera') return 'Камер 2, өвөлжөөний баруун тал, хоньдоос ≈ 120 м';
  if(x.mod==='feed') return x.lv==='alarm'?`${ST.hayDays} хоногийн өвс үлдлээ, шуурганаас өмнө захиална уу`:`${ST.hayDays} хоногийн өвс үлдлээ`; return ''; }
/* module status = the worst of its own reading and its active issues */
{ const _ev=evalModule; evalModule=function(id){ const r=_ev(id); if(r.s==='off') return r;
    const top=ISS.filter(x=>x.mod===id&&!x.legacy&&issOn(x)).sort((a,b)=>(LV_N[b.lv]-LV_N[a.lv])||(b.w-a.w))[0];
    return top&&LV_N[top.lv]>LV_N[r.s]?Object.assign({},r,{s:top.lv,m:top.t}):r; }; }
activeAlerts=function(){ return ISS.filter(issOn).sort((a,b)=>(LV_N[b.lv]-LV_N[a.lv])||(b.w-a.w)).map(x=>{ const m=MODULES.find(q=>q.id===x.mod);
    const since=x.legacy?ST.since[x.mod]:ST.issSince[x.id];
    return {m,iss:x,lv:x.lv,a:{title:x.t,sub:x.legacy?legacySub(x):x.sub,time:hhmm(since||new Date())}}; }); };
const issAcked=x=>x.iss.legacy?!!ST.ack[x.m.id]:!!ST.issAck[x.iss.id];
rankedIssues=function(){ return activeAlerts().map(x=>({...x,acked:issAcked(x)})).sort((a,b)=>(a.acked-b.acked)||(LV_N[b.lv]-LV_N[a.lv])||(b.iss.w-a.iss.w)); };
function issViz(x){ const c=x.lv==='alarm'?'#B9281D':'#C98A12';
  return `<svg viewBox="0 0 120 120"><circle cx="60" cy="62" r="40" fill="${c}" opacity=".1"/><g class="gi" transform="translate(36 38) scale(2)" fill="none" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${RAIL_ICON[x.m.id]||''}</g><circle cx="94" cy="28" r="10" fill="${c}" opacity=".2"/><circle class="pulse" cx="94" cy="28" r="5" fill="${c}"/></svg>`; }
cardHtml=function(x,i){ const m=x.m, lv=x.lv, L=x.iss.legacy, key=L?m.id:x.iss.id, act=L?ISSUE_ACT[m.id]:x.iss.act;
  const when=L?whenTx(Object.assign({},m,{status:lv})):(lv==='alarm'?'Одоо':'Өнөөдөр');
  return `<article class="ic5 ${lv}${x.acked?' acked':''}" data-id="${m.id}" style="--i:${i}"><div class="body">
    <div class="when">${x.acked?'Хүлээн авсан · ':''}${when} · ${m.name}</div>
    <h3>${x.a.title}</h3><p class="sub">${x.a.sub}</p>
    <div class="act">${act&&ROLE==='owner'?`<button class="pri" data-do="${key}">${act[0]}</button>`:''}${x.acked?'':`<button data-ack="${key}">Хүлээн авлаа</button>`}<button data-more="${m.id}">Дэлгэрэнгүй</button></div></div>
    <button class="viz" data-more="${m.id}" aria-label="${m.name} дэлгэрэнгүй">${L?vizSvg(Object.assign({},m,{status:lv})):issViz(x)}<span>${L?(VIZ_CAP[m.id]||m.name):m.name}</span></button></article>`; };
istack.addEventListener('click',e=>{ const t=e.target.closest('button'); if(!t) return; const k=t.dataset.do||t.dataset.ack, x=k&&ISS.find(q=>q.id===k&&!q.legacy); if(!x) return;
  e.stopImmediatePropagation(); ST.issAck[x.id]=true;
  if(t.dataset.do){ ST.iss[x.id]=false; refresh(); showToast(x.act[1]); } else { refresh(); showToast('Хүлээн авлаа. Бусад гишүүдэд мэдэгдлээ'); } },true);
/* Туршилт: every module's red and yellow issues, ranked, one switch each */
function renderDemo(){ const groups=MOD_ORDER.filter(isOn).map(id=>[id,ISS.filter(x=>x.mod===id).sort((a,b)=>(LV_N[b.lv]-LV_N[a.lv])||(b.w-a.w))]).filter(g=>g[1].length);
  const row=x=>`<label><input type="checkbox" ${x.legacy?`data-k="${x.dk}"`:`data-iss="${x.id}"`}><i class="dlv ${x.lv}" aria-label="${x.lv==='alarm'?'Аюул':'Анхааруулга'}"></i><span class="t">${x.t}</span></label>`;
  demo.innerHTML=`<small>Асуудал үүсгэж dashboard-ийн хариуг харах. Улаан нь аюул, шар нь анхааруулга. Модуль бүрт яаралтай нь эхэнд.</small>`+
    groups.map(([id,l])=>`<div class="dg">${MODULES.find(m=>m.id===id).name}</div>${l.map(row).join('')}`).join('')+
    `<div class="dg">Систем</div><label><input type="checkbox" data-k="net"><i class="dlv alarm"></i><span class="t">Холболт тасарсан</span></label>`+
    `<button class="ghost" id="demoReset">Бүгдийг хэвийн болгох</button>`;
  syncDemo(); }
syncDemo=function(){ const set=(sel,v)=>{ const el=demo.querySelector(sel); if(el) el.checked=!!v; }, p=ST.waterLevel*100;
  set('[data-k="water"]',p<TH.wAlarm); set('[data-k="waterw"]',p>=TH.wAlarm&&p<TH.wWarn); set('[data-k="wolf"]',ST.wolf);
  set('[data-k="hay"]',ST.hayDays<TH.hAlarm); set('[data-k="hayw"]',ST.hayDays>=TH.hAlarm&&ST.hayDays<TH.hWarn); set('[data-k="fence"]',ST.fenceFault); set('[data-k="net"]',ST.offline);
  ISS.forEach(x=>{ if(!x.legacy) set(`[data-iss="${x.id}"]`,ST.iss[x.id]); }); };
demo.addEventListener('change',e=>{ const t=e.target, on=t.checked;
  if(t.dataset.iss){ ST.iss[t.dataset.iss]=on; if(on){ ST.issSince[t.dataset.iss]=new Date(); delete ST.issAck[t.dataset.iss]; } refresh(); return; }
  if(t.dataset.k==='waterw'){ ST.waterLevel=on?0.25:0.72; refresh(); } if(t.dataset.k==='hayw'){ ST.hayDays=on?6:18; refresh(); } });
demo.addEventListener('click',e=>{ if(!e.target.closest('#demoReset')) return; clearInterval(pumpT);
  ST.waterLevel=0.72; ST.wolf=false; ST.hayDays=18; ST.fenceFault=false; ST.offline=false; ST.offSince=0; ST.iss={}; ST.issAck={}; refresh(); });
demoBtn.addEventListener('click',()=>{ if(!demo.hidden) renderDemo(); });
renderDemo();

/* ===== v11: phone fixes ===== */
{ const sync=()=>document.body.classList.toggle('psheet',panel.classList.contains('open'));
  new MutationObserver(sync).observe(panel,{attributes:true,attributeFilter:['class']});
  new MutationObserver(()=>document.body.classList.toggle('demoopen',!demo.hidden)).observe(demo,{attributes:true,attributeFilter:['hidden']}); }
{ const fitMap=()=>{ if(isNarrow()&&document.body.classList.contains('live')){ const h=lcamCard.offsetHeight; if(h&&mapCard.style.height!==h+'px'){ mapCard.style.height=h+'px'; lmap&&lmap.invalidateSize(); } } };
  const _au=aiUnderMap; aiUnderMap=function(){ _au(); fitMap(); }; addEventListener('resize',fitMap); setInterval(fitMap,1500); }
abRight.insertAdjacentHTML('afterbegin','<button class="ab-ic msb" id="abSearch" aria-label="Мал хайх" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg></button>');
{ const sb=document.getElementById('abSearch'), inp=document.getElementById('sq');
  const setS=on=>{ document.body.classList.toggle('msrch',on); sb.setAttribute('aria-expanded',String(on)); if(on) setTimeout(()=>inp.focus(),30); };
  sb.addEventListener('click',e=>{ e.stopPropagation(); setS(!document.body.classList.contains('msrch')); });
  document.addEventListener('click',e=>{ if(document.body.classList.contains('msrch')&&!e.target.closest('.srch')&&!e.target.closest('#abSearch')) setS(false); });
  addEventListener('keydown',e=>{ if(e.key==='Escape') setS(false); }); }

/* ===== HerdLink platform bridge: the real user, farm, sensors and actions behind this UI ===== */
if(HL_BOOT){ (function(){
  const B=HL_BOOT, farmId=B.farm.id, owner=B.farm.role==='owner';
  const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const api=(p,o)=>{ o=o||{}; const m=o.method||'GET';
    return fetch('/api'+p,{method:m,credentials:'same-origin',headers:m==='GET'?undefined:{'content-type':'application/json'},body:m==='GET'?undefined:JSON.stringify(o.body||{})})
      .then(async r=>{ if(r.status===401){ location.replace('/login'); throw new Error('auth'); } const d=await r.json().catch(()=>({})); if(!r.ok) throw new Error(d.error||'Алдаа гарлаа'); return d; }); };
  const fail=e=>{ if(e&&e.message!=='auth') showToast(e.message); };
  let alerts=B.ov.alerts, gatewaySeen=B.ov.gatewaySeen;

  /* who is signed in */
  const nm=B.me.name;
  ubtn.textContent=nm.slice(0,1).toUpperCase();
  document.getElementById('uName').textContent=nm;
  document.getElementById('uRole').textContent=owner?'Эзэн, бүх эрхтэй':'Туслах малчин';
  [PF.owner,PF.viewer].forEach(p=>Object.assign(p,{full:nm,name:nm,role:owner?'Эзэн':'Туслах малчин',phone:B.me.phone,farm:B.farm.name,place:B.farm.name,since:''}));
  const lo=umenu.querySelector('[data-logout]'); lo.hidden=false;
  lo.addEventListener('click',()=>api('/auth/logout',{method:'POST'}).finally(()=>location.replace('/login')));

  /* old addresses from the first version open the matching place here */
  if(location.pathname==='/settings'){ history.replaceState(null,'','/'); openSettings('users'); }
  else if(location.pathname!=='/'){ history.replaceState(null,'','/'); }

  /* the registry page saved: herd size on home and the board follows */
  addEventListener('message',e=>{ if(!e.data||(e.data.hl!=='registry-changed'&&e.data.hl!=='mod-changed')) return;
    api(`/farms/${farmId}/overview`).then(ov=>{ ST.herd=ov.animals; const m=MODULES.find(x=>x.id==='registry'); if(m) m.baseMetric=`${ST.herd.toLocaleString('ru-RU')} толгой`; refresh(); }).catch(()=>{}); });

  /* the board's live camera / map cards only for modules the farm has switched on */
  { const _lo=liveOn; liveOn=function(){ return _lo()&&(isOn('camera')||isOn('gps')); };
    const liveCards=()=>{ const cam=isOn('camera'), gps=isOn('gps');
      lcamCard.classList.toggle('hl-off',!cam); mapCard.hidden=!gps;
      if(!cam&&gps&&!isNarrow()) mapCard.style.top=(abH()+12)+'px'; };
    const _rf=refresh; refresh=function(){ _rf(); liveCards(); liveVis(); }; liveCards(); }
  /* reload on a module page: show home again once the module is open (or did not open) */
  { const t0=Date.now(), deep=()=>{ if(modOpen||!settingsEl.hidden||!profileEl.hidden||!storeEl.hidden||Date.now()-t0>4000) document.documentElement.classList.remove('hl-deep','hl-boot'); else setTimeout(deep,100); }; deep(); }
  /* the chosen day/night mode survives a reload */
  { try{ const sv=localStorage.getItem('hl-phase'); if(sv==='day'||sv==='night'){ phaseMode=sv; document.querySelectorAll('.seg button').forEach(s=>s.setAttribute('aria-pressed',String(s.dataset.phase===sv))); applyPhase(); railStatus(); } }catch(_){}
    const _ap=applyPhase; applyPhase=function(){ _ap(); try{ if(phaseMode==='auto') localStorage.removeItem('hl-phase'); else localStorage.setItem('hl-phase',phaseMode); }catch(_){} }; }
  /* settings, profile and the store keep their place in the address, so a reload opens them again */
  { const OV=[['settings',settingsEl],['profile',profileEl],['store',storeEl]];
    const sync=()=>{ if(/^#m-/.test(location.hash)) return; const open=OV.find(([,el])=>!el.hidden);
      const want=open?'#'+open[0]+(open[0]==='settings'&&typeof setCur==='string'?'-'+setCur:''):'';
      if(location.hash!==want&&!(want===''&&!/^#(settings|profile|store)/.test(location.hash))) history.replaceState(null,'',location.pathname+location.search+want); };
    const mo=new MutationObserver(sync); OV.forEach(([,el])=>mo.observe(el,{attributes:true,attributeFilter:['hidden']}));
    document.getElementById('snav')&&document.getElementById('snav').addEventListener('click',()=>setTimeout(sync,0));
    const m=location.hash.match(/^#(settings|profile|store)(?:-([a-z]+))?/);
    if(m) setTimeout(()=>{ if(m[1]==='settings') openSettings(SETS.some(([k])=>k===m[2])?m[2]:undefined); else if(m[1]==='profile') openProfile(); else openStore(); },450); }

  /* a farm's own numbers only: no sensor yet → "—", never the sample figure */
  STATUS_DOT.none='var(--off)'; MET_COL.none=MET_COL.off;
  const NONE={water:'Мэдрэгчгүй',fence:'Мэдрэгчгүй',feed:'Бүртгэлгүй',camera:'Камергүй',gate:'Төхөөрөмжгүй',env:'Мэдрэгчгүй',drone:'Төхөөрөмжгүй',gps:'Хүзүүвчгүй'};
  const MODSUM={}, MODRAW={}; // filled from the module stores below (MODRAW: the last /mod/<id> answer)
  let CAMALARM=null; // the newest camera alarm of the last hour nobody acknowledged (camera events + /mod/camera "ack" logs)
  { const _ev=evalModule; evalModule=function(id){ if(!isOn(id)) return _ev(id);
      if((id==='water'||id==='fence')&&!(ST.has&&ST.has[id])) return {s:'none',m:NONE[id]};
      if(id==='feed') { const d=MODSUM.feed&&MODSUM.feed.days; if(d==null) return {s:'none',m:MODSUM.feed?MODSUM.feed.m:NONE.feed};
        ST.hayDays=d; const m=`Өвс ${d} хоног`; return d<TH.hAlarm?{s:'alarm',m}:d<TH.hWarn?{s:'warn',m}:{s:'ok',m}; }
      if(id==='camera'&&!(camData&&camData.cameras.length)) return ST.wolf?_ev(id):{s:'none',m:NONE.camera};
      if(id==='gate'||id==='env'||id==='drone') { const x=MODSUM[id]; return x?{s:x.s||'ok',m:x.m}:{s:'none',m:NONE[id]}; }
      return _ev(id); }; }
  { const _mf=metFor; metFor=function(m){ const r=_mf(m), none=m.status==='none';
      switch(m.id){
        case 'water': return [none?'—':r[0],r[1]];
        case 'fence': return [none?'—':ST.fenceFault?'0 кВ':(ST.fenceKv!=null?ST.fenceKv.toFixed(1)+' кВ':'—'),r[1]];
        case 'feed': return [none?'—':r[0],r[1]];
        case 'camera': return [ST.wolf?(CAMALARM&&/чоно/i.test(CAMALARM.text)?'Чоно':'Дохио'):none?'—':((m.metric||'').split(' ')[0]||'—'),r[1]];
        case 'registry': return [ST.herd!=null?ST.herd.toLocaleString('ru-RU'):'—',r[1]];
        case 'gps': return [none?'—':r[0],r[1]];
        case 'env': case 'drone': case 'gate': { const x=MODSUM[m.id]; return [x&&x.big!=null?x.big:'—',r[1]]; } }
      return r; }; }
  NUM_MAT.none=NUM_MAT.ok;
  { const _nf=numFor; numFor=function(m){ const r=_nf(m), none=m.status==='none', N=t=>['',`${NONE[m.id]} · ${t}`];
      switch(m.id){
        case 'water': return none?N('Усны сав'):r;
        case 'fence': return none?N('Хашаа'):[ST.fenceFault?'0':ST.fenceKv!=null?ST.fenceKv.toFixed(1):'',r[1]];
        case 'feed': return none?N('Өвс'):r;
        case 'camera': return ST.wolf?['',`${CAMALARM?CAMALARM.text:'Дохио'} · Камер`]:none?N('Камер'):[((m.metric||'').split(' ')[0]||''),'Камер'];
        case 'registry': return ['',ST.herd!=null?`${ST.herd.toLocaleString('ru-RU')} толгой мал`:r[1]];
        case 'env': { const x=MODSUM.env; return x&&x.big?[x.big,'Хашааны хэм']:N('Хашааны орчин'); }
        case 'drone': { const x=MODSUM.drone; return x&&x.big&&x.big!=='—'?[x.big,'Дрон цэнэг']:N('Дрон'); }
        case 'gate': { const x=MODSUM.gate; return ['',x?x.m:`${NONE.gate} · Хаалга`]; } }
      return r; }; }
  { const _hv=homeVitals; homeVitals=function(){ const out=_hv(), M=id=>MODULES.find(x=>x.id===id)||{};
      return out.map(([lab,val])=>{
        if(lab==='Ус') return [lab,ST.has&&ST.has.water?val:'—'];
        if(lab==='Өвс') return [lab,MODSUM.feed&&MODSUM.feed.days!=null?`${MODSUM.feed.days} хоног`:'—'];
        if(lab==='Хашаа') return [lab,ST.has&&ST.has.fence?val:'—'];
        if(lab==='Камер') return [lab,camData&&camData.cameras.length?val:'—'];
        if(lab==='Мал') return [lab,ST.herd!=null?val:'—'];
        return [lab,val]; }); }; }
  /* gate / env / drone / feed summaries from the farm's module store (what the module page saved and the gateway sent) */
  const fresh=(s,ms)=>s&&Date.now()-s.ts<(ms||30*60000);
  const SUMF={
    env:d=>{ const t=Object.keys(d.sensors).filter(k=>/^env\.temp(:|$)/.test(k)&&!/:out$/.test(k)).map(k=>d.sensors[k]).filter(x=>fresh(x));
      if(!t.length) return d.items.length?{m:'Мэдрэгч холбогдоогүй',s:'none'}:null; const v=Math.round(t.reduce((a,x)=>a+x.v,0)/t.length);
      return {m:`${v<0?'−'+Math.abs(v):v}°C`,big:`${v<0?'−'+Math.abs(v):v}°`}; },
    gate:d=>{ const g=d.items.filter(i=>i.kind==='gate'); if(!g.length) return null;
      const open=g.filter(i=>{ const s=d.sensors['gate.open:'+i.id]; return fresh(s)&&s.v>=0.5; }).length, known=g.filter(i=>fresh(d.sensors['gate.open:'+i.id])).length;
      if(!known) return {m:`${g.length} хаалга, мэдрэгчгүй`,big:String(g.length),s:'none'};
      return {m:open?`${open} нээлттэй`:'Хаалттай',big:open?`${open} нээлттэй`:'Хаалттай'}; },
    drone:d=>{ const dr=d.items.filter(i=>i.kind==='drone'); if(!dr.length) return null;
      const b=dr.map(i=>d.sensors['drone.batt:'+i.id]).filter(x=>fresh(x,3600e3));
      if(!b.length) return {m:'Холбогдоогүй',big:'—',s:'none'}; const v=Math.round(Math.max(...b.map(x=>x.v))); return {m:`Бэлэн, ${v}%`,big:`${v}%`}; },
    feed:d=>d.summary||null,
  };
  const ymd=t=>{ const d=new Date(t); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  const dOf=s=>{ const [y,m,d]=String(s).split('-').map(Number); return new Date(y,(m||1)-1,d||1); };
  function feedSum(d){ const feeds=d.items.filter(i=>i.kind==='feed'); if(!feeds.length) return null;
    const hay=feeds.find(i=>/^өвс/i.test(String(i.data.name||'').trim())); if(!hay) return {m:'Өвс бүртгээгүй',days:null};
    const x=hay.data, today=ymd(Date.now()), cut=String(x.cut||x.start||today), start=String(x.start||cut), daily=+x.daily||0;
    const logs=d.logs.filter(l=>l.item===hay.id), fed={};
    logs.forEach(l=>{ if(l.kind==='feeding'&&l.data&&l.data.d&&!(l.data.d in fed)) fed[l.data.d]=+l.data.a||0; }); // logs come newest first
    const deliv=logs.filter(l=>l.kind==='delivery'&&l.data&&String(l.data.d)>=cut).reduce((a,l)=>a+(+l.data.a||0),0);
    const use=day=>day in fed?fed[day]:daily; let used=0;
    for(let t=dOf(start>cut?start:cut);ymd(t)<=today;t.setDate(t.getDate()+1)) used+=use(ymd(t));
    const left=(+x.total||0)+deliv-(+x.used0||0)-used;
    let rate=daily; if(!rate){ let s7=0; for(let k=0;k<7;k++){ const t=new Date(); t.setDate(t.getDate()-k); s7+=use(ymd(t)); } rate=s7/7; }
    if(!(rate>0)) return {m:'Өдрийн хэрэглээ бүртгээгүй',days:null};
    return {days:Math.max(0,Math.floor(left/rate)),left,unit:x.unit||''}; }
  const loadSum=id=>{ if(!isOn(id)) return; api(`/farms/${farmId}/mod/${id}?hours=${id==='env'?24:2}&days=${id==='feed'?30:1}`).then(d=>{ MODRAW[id]=d;
      if(id==='feed') d.summary=feedSum(d);
      const r=SUMF[id](d); if(r) MODSUM[id]=r; else delete MODSUM[id]; refresh(); }).catch(()=>{}); };
  const loadSums=()=>['env','gate','drone','feed'].forEach(loadSum);
  ISS.forEach(x=>{ if(!x.legacy) return; const on=x.on; // a module without its own sensor/data never raises the old prototype alerts
    if(x.mod==='feed') x.on=()=>!!(MODSUM.feed&&MODSUM.feed.days!=null)&&on();
    if(x.mod==='water') x.on=()=>!!(ST.has&&ST.has.water)&&on();
    if(x.mod==='fence') x.on=()=>!!(ST.has&&ST.has.fence)&&on(); });
  loadSums(); setInterval(loadSums,120000);
  addEventListener('message',e=>{ if(e.data&&e.data.hl==='mod-changed'&&SUMF[e.data.module]) loadSum(e.data.module); });

  /* module summary lines from the farm's data */
  let gpsData=null, camData=null, loadGps=()=>{}, loadCams=()=>{};
  { const setM=(id,t)=>{ const m=MODULES.find(x=>x.id===id); if(m){ m.baseMetric=t; } };
    setM('registry',`${ST.herd.toLocaleString('ru-RU')} толгой`);
    loadGps=()=>api(`/farms/${farmId}/gps`).then(c=>{ gpsData=c; if(c.length) setM('gps',`${c.length} хүзүүвч`); drawCollars(); refresh(); }).catch(()=>{});
    loadCams=()=>Promise.all([api(`/farms/${farmId}/cameras`),isOn('camera')?api(`/farms/${farmId}/mod/camera?hours=1&days=2`).catch(()=>null):null]).then(([r,cm])=>{ camData=r;
      const acks=((cm&&cm.logs)||[]).filter(l=>l.kind==='ack'), acked=e=>acks.some(l=>l.data&&(l.data.det===e.id||(l.item==='cam'+e.cameraId&&+l.data.ts===e.ts)));
      CAMALARM=r.events.filter(e=>e.level==='alarm'&&Date.now()-e.ts<3600e3&&!acked(e)).pop()||null;
      if(CAMALARM){ const c=r.cameras.find(k=>k.id===CAMALARM.cameraId); CAMALARM.cam=c?c.name:''; }
      if(!!CAMALARM!==!!ST.wolf){ ST.wolf=!!CAMALARM; if(CAMALARM){ ST.since.camera=new Date(CAMALARM.ts); } } const on=r.cameras.filter(c=>c.online).length; if(r.cameras.length) setM('camera',`${on}/${r.cameras.length} бичиж байна`); camCard(); refresh(); }).catch(()=>{});
    loadGps(); loadCams(); setInterval(()=>{ loadGps(); loadCams(); },60000); }

  /* board cards: the farm's cameras and collars instead of the 3D samples */
  function camCard(){ const cams=(camData&&camData.cameras||[]).filter(c=>c.online).slice(0,3), card=lcamCard, v=document.getElementById('lcamV');
    let no=v.querySelector('.hl-no'); if(!no){ no=document.createElement('div'); no.className='hl-no'; v.appendChild(no); }
    no.hidden=!!cams.length; no.innerHTML='<b>Камер холбогдоогүй</b><span>Камерыг gateway-д холбоход энд гарна</span>';
    { const res=document.getElementById('camRes'), rec=card.querySelector('.o-tr'); if(res) res.hidden=true; if(rec) rec.hidden=!cams.length; // no video stream: no resolution / recording claims
      if(!cams.length){ LCAMS[0].n=(camData&&camData.cameras.length)?'Камер салсан':'Камер'; LCAMS[0].w=''; }
      const tabs=card.querySelector('.cam-tabs'); if(tabs) tabs.hidden=cams.length<2; }
    card.querySelectorAll('[data-cam]').forEach((b,i)=>{ const c=cams[i]; b.hidden=cams.length?!c:i>0; if(c) b.textContent=c.name; if(c&&LCAMS[i]){ LCAMS[i].n=c.name; LCAMS[i].w=''; } });
    if(lcamIx>=Math.max(1,cams.length)) lcamSel(0); else lcamSel(lcamIx);
    const recent=(camData&&camData.events||[]).filter(e=>e.level!=='info'&&Date.now()-e.ts<3600e3).pop(), det=card.querySelector('.det');
    if(det&&recent) det.textContent=`${recent.text} · ${hhmm(new Date(recent.ts))}`;
    v.classList.toggle('hl-det',!!recent); }
  const HERD_COL={sheep:'#F3EFE6',cattle:'#A0623E',horse:'#5B4636',horse2:'#7A6A55',horse3:'#C08A4A'}, HERD_N={sheep:'Хонь',cattle:'Үхэр',horse:'Адуу',horse2:'Адуу',horse3:'Адуу'};
  let collarG=null;
  HLMAP_REAL=el=>{ lmap=L.map(el,{zoomControl:false,attributionControl:true,preferCanvas:true,scrollWheelZoom:true}).setView(CAMP,14);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:18,attribution:'Esri, Maxar'}).addTo(lmap);
    collarG=L.layerGroup().addTo(lmap); setTimeout(drawCollars,60); };
  function drawCollars(){ if(!lmap||!collarG) return; collarG.clearLayers(); const list=(gpsData||[]).filter(c=>c.fixes.length);
    const card=document.getElementById('lvMap'); let no=card.querySelector('.hl-no');
    if(!no){ no=document.createElement('div'); no.className='hl-no'; no.innerHTML='<b>GPS хүзүүвч холбогдоогүй</b><span>Хүзүүвч байршлаа илгээхэд энд гарна</span>'; card.appendChild(no); }
    no.hidden=!!list.length; if(!list.length){ document.getElementById('mapCnt').textContent=''; return; }
    const pts=list.map(c=>{ const f=c.fixes[c.fixes.length-1], ll=[f[1],f[2]];
      L.circleMarker(ll,{radius:5,color:'rgba(0,0,0,.55)',weight:1,fillColor:HERD_COL[c.herd]||'#fff',fillOpacity:1}).addTo(collarG)
        .bindPopup(`<b>${esc(c.animalTag||c.serial)}</b><br>${HERD_N[c.herd]||''} · ${hhmm(new Date(f[0]))} · ${c.battery}%`); return ll; });
    const fit=()=>{ lmap.invalidateSize(); if(lmap.getSize().x) lmap.fitBounds(L.latLngBounds(pts).pad(0.25),{maxZoom:16}); };
    fit(); setTimeout(fit,150); setTimeout(fit,800);
    const per={}; list.forEach(c=>{ const n=HERD_N[c.herd]||c.herd; per[n]=(per[n]||0)+1; });
    document.getElementById('mapLg').innerHTML=Object.entries(per).map(([n,k])=>`<span><i style="background:${HERD_COL[list.find(c=>(HERD_N[c.herd]||c.herd)===n).herd]}"></i>${n} ${k}</span>`).join('');
    const last=Math.max(...list.map(c=>c.fixes[c.fixes.length-1][0])), old=Date.now()-last>2*3600e3;
    { const lv=mapCard.querySelector('.lv-live'); if(lv) lv.hidden=old; }
    document.getElementById('mapCnt').textContent=old?`${list.length} хүзүүвч · сүүлд ${new Date(last).toLocaleString('mn-MN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}`:`${list.length} хүзүүвч`; }

  /* switching a module on is saved for the farm */
  { const _on=moduleOn; moduleOn=function(id){ const was=isOn(id); _on(id); if(!was) api(`/farms/${farmId}/modules`,{method:'POST',body:{module:id}}).catch(fail); }; }

  /* no weather source yet: show the clock and the farm, hide the sample forecast */
  document.getElementById('wxTemp').hidden=true; document.querySelector('#wxBtn svg').style.display='none';
  document.querySelector('#wxBtn .d span').textContent=B.farm.name; document.getElementById('alertBtn').hidden=true;

  /* "Хүлээн авлаа" is saved on the server and seen by every member */
  const ackT={...ST.ack}; let quiet=false;
  const syncAcks=()=>{ quiet=true; alerts.forEach(a=>{ if(a.ackedAt) ackT[a.module]=true; }); quiet=false; };
  ST.ack=new Proxy(ackT,{ set(t,k,v){ const was=t[k]; t[k]=v;
    if(v===true&&!was&&!quiet&&k==='camera'&&CAMALARM){ const e=CAMALARM; api(`/farms/${farmId}/mod/camera/logs`,{method:'POST',body:{kind:'ack',item:'cam'+e.cameraId,data:{det:e.id,ts:e.ts,level:e.level,text:e.text}}}).then(()=>loadCams()).catch(fail); }
    if(v===true&&!was&&!quiet){ const a=alerts.find(x=>x.module===k&&!x.ackedAt); if(a) api(`/farms/${farmId}/alerts/${a.id}`,{method:'PATCH',body:{ack:true}}).catch(fail); }
    return true; } });
  syncAcks();

  /* commands go to the gateway through FarmHub */
  const cmd=kind=>api(`/farms/${farmId}/commands`,{method:'POST',body:{kind}}).then(()=>showToast('Насос асаах команд төхөөрөмж рүү илгээлээ')).catch(fail);
  pumpOn=function(){ cmd('pump_on'); };
  ISSUE_ACT.water=['Насос асаах',()=>cmd('pump_on')];

  /* live values */
  const apply=(state,seen)=>{ gatewaySeen=seen; hlApplyState(state,seen); refresh(); };
  const reload=()=>api(`/farms/${farmId}/overview`).then(ov=>{ alerts=ov.alerts; syncAcks(); apply(ov.state,ov.gatewaySeen); }).catch(fail);
  let ws=null, tries=0;
  const connect=()=>{ ws=new WebSocket(`${location.protocol==='https:'?'wss':'ws'}://${location.host}/api/farms/${farmId}/live`);
    ws.onopen=()=>{ tries=0; reload(); };
    ws.onmessage=e=>{ if(e.data==='pong') return; const m=JSON.parse(e.data);
      if(m.t==='state') apply(m.state,m.gatewaySeen);
      else if(m.t==='alerts') reload();
      else if(m.t==='command'&&m.command.status==='done') showToast('Насос асав, сав дүүрч байна');
      else if(m.t==='command'&&m.command.status==='failed') showToast('Насос асаах команд биелсэнгүй'); };
    ws.onclose=()=>setTimeout(connect,Math.min(30000,1000*2**tries++)); };
  connect();
  setInterval(()=>{ if(ws&&ws.readyState===1) ws.send('ping'); },30000);
  setInterval(()=>{ hlApplyState(null,gatewaySeen); refresh(); },60000); // a silent gateway turns into "offline" over time

  /* animal search from the registry */
  { const sq=document.getElementById('sq'), sres=document.getElementById('sres'); let t;
    sq.addEventListener('input',e=>{ e.stopImmediatePropagation(); clearTimeout(t); const q=sq.value.trim(); if(!q){ sres.hidden=true; return; }
      t=setTimeout(()=>api(`/farms/${farmId}/animals?q=${encodeURIComponent(q)}`).then(list=>{
        sres.innerHTML=list.length?list.slice(0,8).map(a=>`<button data-hl="${esc(a.id)}"><span><b>${esc(a.name||a.tag)}</b><small>${esc(a.species)}, ${esc(a.sex)}${a.birthYear?', '+a.birthYear:''}</small></span><span class="tagno">${esc(a.tag)}</span></button>`).join('')
          :'<p>Олдсонгүй. Ээмгийн дугаар эсвэл малын нэрийг оруулж үзнэ үү.</p>'; sres.hidden=false; }).catch(fail),200); },true);
    sres.addEventListener('click',e=>{ const b=e.target.closest('[data-hl]'); if(!b) return; e.stopImmediatePropagation(); sres.hidden=true; sq.value='';
      showToast(`${b.querySelector('.tagno').textContent}: малын бүртгэлд байна`); },true); }

  /* settings: thresholds are saved for the farm */
  { const MAP={wWarn:['water_level','warn'],wAlarm:['water_level','alarm'],hWarn:['hay_days','warn'],hAlarm:['hay_days','alarm'],fMin:['fence_kv','alarm']}; let t;
    const save=()=>{ const fw=Math.max(B.th.fence_kv.warn,TH.fMin+1);
      api(`/farms/${farmId}/thresholds`,{method:'PUT',body:{water_level:{warn:TH.wWarn,alarm:TH.wAlarm},hay_days:{warn:TH.hWarn,alarm:TH.hAlarm},fence_kv:{warn:fw,alarm:TH.fMin}}})
        .then(()=>showToast('Босго хадгалагдлаа')).catch(fail); };
    smain.addEventListener('input',e=>{ const k=e.target.dataset&&e.target.dataset.th; if(!k||!MAP[k]) return; clearTimeout(t); t=setTimeout(save,700); }); }

  /* settings: connect a gateway, invite a helper; the dialogs are React (src/islands/Dialogs.tsx) */
  document.addEventListener('click',e=>{ const a=e.target.closest('[data-act="pair"],[data-act="invite"]'); if(!a) return; e.stopImmediatePropagation();
    if(!owner){ showToast('Зөвхөн эзэн хийх боломжтой'); return; }
    window.HL_UI[a.dataset.act==='pair'?'pair':'invite']({ farmId, onDone:m=>{ showToast(m); if(a.dataset.act==='invite') loadMembers(); else { DEVICES=null; loadDevices(); } } });
  },true);

  /* ===== the farm's own data everywhere else: no sample names, places, figures or events ===== */
  if(!owner) ROLE='viewer';
  const M_=id=>MODULES.find(x=>x.id===id);
  const fmtN=n=>Number(n||0).toLocaleString('ru-RU');
  const whenTs=ts=>{ const d=new Date(ts), t=new Date(); if(d.toDateString()===t.toDateString()) return hhmm(d);
    const y=new Date(t.getTime()-864e5); if(d.toDateString()===y.toDateString()) return 'Өчигдөр '+hhmm(d); return `${d.getMonth()+1}/${d.getDate()}`; };
  const agoTx=()=>{ const m=offAgo(); return m<60?`${m} минутын`:m<48*60?`${Math.round(m/60)} цагийн`:`${Math.round(m/1440)} хоногийн`; };
  const pct=()=>Math.round(ST.waterLevel*100), kvTx=()=>ST.fenceKv!=null?ST.fenceKv.toFixed(1):'—';
  STATUS_TEXT.none='Мэдээгүй'; BADGE.none='МЭДЭЭГҮЙ'; STAT_SVG.none=STAT_SVG.off;
  ['site','abCrumb'].forEach(id=>{ const el=document.getElementById(id); if(el) el.textContent=B.farm.name; });
  { const t=document.querySelector('.ghd .ttl small'); if(t) t.textContent=B.farm.name; }
  /* decoration that read as data: the weighing scale screen on the feed plot */
  { const c=scaleTex.image, g=c.getContext('2d'); g.fillStyle='#16201A'; g.fillRect(0,0,c.width,c.height); g.fillStyle='#7EE08F'; g.font='bold 68px system-ui,sans-serif'; g.textAlign='center'; g.textBaseline='middle'; g.fillText('--.-',c.width/2,c.height/2+4); scaleTex.needsUpdate=true; }
  /* the water tank's size and daily use are not known: thresholds speak in % only */
  THDEF[0][5]=v=>`${v}%-иас доош ороход`; THDEF[1][5]=v=>`${v}%-иас доош ороход`;

  /* ---- registry: species, sex / young split, registrations this month ---- */
  const SP_COL={хонь:'#3F8F5A',ямаа:'#D9A23A',үхэр:'#A0623E',адуу:'#4F6FA8',тэмээ:'#B98E6C'};
  const cap=s=>s?s[0].toUpperCase()+s.slice(1):s;
  let REG={total:ST.herd||0,month:0,list:[]};
  SPECIES.length=0; REG_SPLIT.length=0;
  function regRing(){ const ring=regT.content.children.find(g=>g.isGroup&&g.children.length&&g.children.every(c=>c.geometry&&c.geometry.type==='ExtrudeGeometry'))||regT._hlRing; if(!ring) return; regT._hlRing=ring;
    ring.children.slice().forEach(c=>{ ring.remove(c); c.geometry.dispose(); });
    const tot=SPECIES.reduce((a,x)=>a+x[1],0); ring.visible=!!tot; if(!tot) return; const RO=0.86, RI=0.6; let a=-Math.PI/4;
    SPECIES.forEach(([n,k])=>{ const da=k/tot*Math.PI*2, g=SPECIES.length>1?0.035:0, a0=a+g, a1=a+da-g; a+=da;
      const sh=new THREE.Shape(); sh.absarc(0,0,RO,a0,a1,false); sh.absarc(0,0,RI,a1,a0,true);
      const geo=new THREE.ExtrudeGeometry(sh,{depth:0.09,bevelEnabled:true,bevelThickness:0.02,bevelSize:0.015,bevelSegments:1,curveSegments:24});
      const m=new THREE.Mesh(geo,mat(SP_COL[n.toLowerCase()]||'#8A8A80',{roughness:0.6})); m.rotation.x=-Math.PI/2; m.position.y=0.005; m.castShadow=true; m.receiveShadow=true; ring.add(m); }); }
  const loadReg=()=>api(`/farms/${farmId}/registry`).then(list=>{ const live=list.filter(a=>!a.exitAt), y=new Date().getFullYear(), m0=new Date(); m0.setDate(1); m0.setHours(0,0,0,0);
      const by={}; live.forEach(a=>{ const k=a.species; const e=by[k]||(by[k]=[0,0,0,0]); e[0]++; const young=a.birthYear!=null&&a.birthYear>=y; e[young?3:a.sex==='эм'?1:2]++; });
      const order=['хонь','ямаа','үхэр','адуу','тэмээ'], keys=Object.keys(by).sort((a,b)=>(order.indexOf(a)+99*(order.indexOf(a)<0))-(order.indexOf(b)+99*(order.indexOf(b)<0)));
      SPECIES.length=0; REG_SPLIT.length=0; keys.forEach(k=>{ SPECIES.push([cap(k),by[k][0],SP_COL[k]||'#8A8A80']); REG_SPLIT.push([by[k][1],by[k][2],by[k][3]]); });
      if(regSel>=SPECIES.length) regSel=0;
      REG={total:live.length,month:list.filter(a=>a.createdAt>=m0.getTime()).length,list};
      HISTORY.length=0; [...list.map(a=>({ts:a.createdAt,t:`${a.tag}${a.name?' ('+a.name+')':''} бүртгэсэн`,w:cap(a.species)})),
        ...list.filter(a=>a.exitAt).map(a=>({ts:a.exitAt,t:`${a.tag} бүртгэлээс гарсан${a.exitReason?', '+a.exitReason:''}`,w:cap(a.species)}))]
        .filter(e=>e.ts&&e.ts<=Date.now()).sort((a,b)=>b.ts-a.ts).slice(0,5).forEach(e=>HISTORY.push([whenTs(e.ts),esc(e.t),esc(e.w),'ok','registry']));
      regRing(); refresh(); }).catch(()=>{});
  loadReg(); addEventListener('message',e=>{ if(e.data&&e.data.hl==='registry-changed') loadReg(); });
  regRing();

  /* ---- gates, cameras: the farm's own lists ---- */
  GATES.length=0; CAMS.length=0;
  const syncLists=()=>{ const g=MODRAW.gate, gs=g?g.items.filter(i=>i.kind==='gate'):[];
    GATES.length=0; gs.forEach(i=>{ const s=g.sensors['gate.open:'+i.id], nm=String(i.data.name||i.id); GATES.push({n:nm.length>8?nm.slice(0,7)+'…':nm,full:nm,open:!!(fresh(s)&&s.v>=0.5),known:fresh(s)}); });
    ST.gateOpenReal=GATES.some(x=>x.open);
    const cams=camData?camData.cameras:[]; CAMS.length=0; cams.forEach(c=>CAMS.push(c.name)); if(camSel>=CAMS.length) camSel=0; };
  { const _r=refresh; refresh=function(){ syncLists(); _r(); }; }

  /* ---- what each card, tag and line says ---- */
  const NONE_LINE={water:'Түвшний мэдрэгч холбогдоогүй',fence:'Хүчдэлийн мэдрэгч холбогдоогүй',feed:'Өвсний нөөц бүртгээгүй',camera:'Камер холбогдоогүй',
    gate:'Хаалга бүртгээгүй',env:'Мэдрэгч холбогдоогүй',drone:'Дрон холбогдоогүй',gps:'Хүзүүвч холбогдоогүй',registry:'Мал бүртгээгүй'};
  const gpsList=()=>(gpsData||[]).filter(c=>c.fixes.length);
  { const _ev=evalModule; evalModule=function(id){ const r=_ev(id); if(r.s==='off') return r;
      if(id==='gps'&&!gpsList().length) return {s:'none',m:NONE.gps};
      if(id==='camera'&&r.s==='alarm'&&CAMALARM) return Object.assign({},r,{m:CAMALARM.text});
      if(id==='drone'&&r.s!=='none'&&!MODSUM.drone) return {s:'none',m:NONE.drone};
      return r; }; }
  Object.assign(LINE,{
    water:m=>m.status==='alarm'?`Түвшин ${pct()}%, яаралтай дүүргэ`:m.status==='warn'?`Түвшин ${pct()}%, дүүргэх цаг болсон`:`Түвшин ${pct()}%`,
    fence:m=>m.status==='alarm'?`Хүчдэл ${kvTx()} кВ, хашааг шалга`:`Хүчдэл ${kvTx()} кВ`,
    gate:()=>{ if(!GATES.length) return NONE_LINE.gate; const op=GATES.filter(g=>g.open); if(!GATES.some(g=>g.known)) return `${GATES.length} хаалга, мэдрэгчгүй`;
      return op.length===0?'Бүх хаалга хаалттай':op.length<=2?op.map(g=>g.full).join(', ')+' нээлттэй':`${op.length} хаалга нээлттэй`; },
    camera:m=>{ const c=camData?camData.cameras:[]; if(m.status==='alarm'&&CAMALARM) return `${CAMALARM.cam?CAMALARM.cam+': ':''}${CAMALARM.text}`;
      return `${c.filter(x=>x.online).length}/${c.length} камер онлайн`; },
    gps:()=>{ const l=gpsList(), f=l.filter(c=>Date.now()-c.fixes[c.fixes.length-1][0]<3600e3).length; return `${l.length} хүзүүвч, ${f} нь сүүлийн 1 цагт`; },
    registry:()=>`Нийт ${fmtN(ST.herd!=null?ST.herd:REG.total)} толгой${REG.month?`, +${REG.month} энэ сард`:''}`,
    env:()=>{ const x=MODSUM.env, o=outT(); return x&&x.big?`Хашаанд ${x.big}${o!=null?`, гадна ${fmtT(o)}°`:''}`:NONE_LINE.env; },
    feed:m=>{ const x=MODSUM.feed; if(!x||x.days==null) return NONE_LINE.feed; return `${feedDate(x.days)} хүртэл хүрнэ${m.status==='alarm'?', яаралтай нэм':m.status==='warn'?', нөөц нэмэх цаг':''}`; },
    drone:m=>m.status==='off'?'Идэвхжүүлээгүй':MODSUM.drone?MODSUM.drone.m:NONE_LINE.drone});
  Object.keys(SUM).forEach(k=>{ SUM[k]=m=>LINE[k](m); }); Object.keys(PANEL_SUB).forEach(k=>{ PANEL_SUB[k]=M_(k)?M_(k).name:''; });
  const outT=()=>{ const s=MODRAW.env&&MODRAW.env.sensors['env.temp:out']; return fresh(s)?Math.round(s.v):null; };

  /* grid cards: modules without data say so instead of drawing sample figures */
  const emptyArt=(id,t,s)=>`<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:18px 18px 54px;text-align:center;color:var(--ci,var(--g-ink))"><i aria-hidden="true" style="width:46px;height:46px;flex:none;opacity:.45;background:currentColor;-webkit-mask:url('data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${RAIL_ICON[id]||''}</svg>`)}') center/contain no-repeat;mask:url('data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${RAIL_ICON[id]||''}</svg>`)}') center/contain no-repeat"></i><b style="font:700 17px 'Golos Text',sans-serif">${t}</b><small style="font-size:13px;opacity:.72;max-width:30ch">${s}</small></div>`;
  const EMPTY={water:['Мэдрэгчгүй','Усны түвшний мэдрэгчийг gateway-д холбоход энд гарна'],fence:['Мэдрэгчгүй','Хашааны хүчдэлийн мэдрэгчийг холбоход энд гарна'],
    feed:['Нөөц бүртгээгүй','Тэжээлийн хуудаснаас Өвс нөөцөө бүртгэнэ үү'],camera:['Камергүй','Камерыг gateway-д холбоход энд гарна'],
    gate:['Хаалга бүртгээгүй','Хаалганы хуудаснаас хаалгаа нэмнэ үү'],env:['Мэдрэгчгүй','Хашааны хэм, чийгийн мэдрэгч холбоход энд гарна'],
    drone:['Дрон холбогдоогүй','Дроныг gateway-д холбоход цэнэг, төлөв энд гарна'],gps:['Хүзүүвчгүй','GPS хүзүүвч байршлаа илгээхэд энд гарна'],registry:['Мал бүртгээгүй','Малын бүртгэлээс малаа нэмнэ үү']};
  const E=id=>emptyArt(id,EMPTY[id][0],EMPTY[id][1]);
  { const _w=ART.water; ART.water=m=>m.status==='none'?E('water'):_w(m).replace(/<small class="wt"[^>]*>[^<]*<\/small>/,''); }
  { const _f=ART.fence; ART.fence=m=>{ if(m.status==='none') return E('fence'); const kv=ST.fenceFault?(ST.fenceKv!=null?ST.fenceKv.toFixed(1):'0.0'):kvTx();
      return _f(m).replace(/(<text class="kv[^"]*"[^>]*>)[^<]*/,`$1${kv}`).replace(/data-tip2="[^"]*"/g,`data-tip2="Хүчдэл ${kv} кВ"`); }; }
  { const _g=ART.gate; ART.gate=m=>{ if(!GATES.length) return E('gate'); const N=GATES.length, op=GATES.filter(g=>g.open).length;
      return _g(m).replace(/<div class="fl" data-tip2="Хашаан дотор">.*?<\/div><div class="fl" data-tip2="Хашаанаас гадна">.*?<\/div>/,`<div class="fl"><b>${N-op}</b><span class="lb">хаалттай</span></div>`).replace(/data-tip2="([^"]*)"/g,(x,t)=>`data-tip2="${esc(t)}"`); }; }
  ART.camera=m=>{ const cams=camData?camData.cameras:[]; if(!cams.length) return E('camera'); const al=CAMALARM;
    if(al){ const k=cams.findIndex(c=>c.id===al.cameraId); if(k>=0&&camSel!==k&&camT>=camHold) camSel=k; } if(camSel>=cams.length) camSel=0;
    const wolfOn=i=>!!al&&al.cameraId===cams[i].id&&/чоно/i.test(al.text), c=cams[camSel], sv=i=>camSvg(i,wolfOn(i)).replace('ЧОНО 94%',al?`ЧОНО${al.confidence?' '+al.confidence+'%':''}`:'ЧОНО');
    const list=cams.map((k,i)=>i===camSel?'':`<li data-cam="${i}" class="${al&&al.cameraId===k.id?'wolf':''}"><span class="th">${sv(i)}</span><span class="tx"><b>${esc(k.name)}</b><small>${al&&al.cameraId===k.id?esc(al.text):k.online?'Онлайн':'Салсан'}</small></span></li>`).join('');
    camShown=camSel;
    return `<div class="c-cam"><div class="cmain"><span id="camMain">${sv(camSel)}</span><span class="scan2"></span><time id="camClock">${hhmm(new Date())}</time><span class="nm">${esc(c.name)} · ${c.online?'онлайн':'салсан'}</span></div><ul>${list}</ul></div>`; };
  { const _rg=ART.registry; ART.registry=m=>{ if(!SPECIES.length) return E('registry'); if(!(regSel<SPECIES.length)) regSel=0;
      return _rg(m).replace(/data-tip2="Эм: /g,'data-tip2="Эм (том мал): ').replace(/data-tip2="Эр: /g,'data-tip2="Эр (том мал): ').replace(/data-tip2="Төл: /g,`data-tip2="Төл (${new Date().getFullYear()} онд төрсөн): `); }; }
  ART.feed=m=>{ const x=MODSUM.feed; if(!x||x.days==null) return emptyArt('feed',x?x.m:EMPTY.feed[0],EMPTY.feed[1]); const d=x.days, tot=Math.max(d,1);
    ST.hayDays=d; ST.hayTotalDays=d; // no "used" history on the card: the bars are the days that are left
    return `<div class="c-f4"><div class="hd"><b>${d}<small>хоногийн өвс</small></b><span class="fhint">${feedDate(d)} хүртэл</span></div>
      <div class="fbars" style="--used:0;--tot:${tot}">${Array.from({length:Math.min(tot,60)},(_,k)=>`<i class="r" data-fb="${k}"></i>`).join('')}<em class="today" style="left:0%">Өнөөдөр</em></div>
      <div class="flg"><span data-fg="r"><i></i>Үлдсэн <b>${fmtN(Math.round(x.left))} ${esc(x.unit)}</b></span></div></div>`; };
  { const _d=ART.drone; ART.drone=m=>m.status==='off'?_d(m):!MODSUM.drone||MODSUM.drone.s==='none'?E('drone'):_d(m); }
  ART.env=m=>{ const d=MODRAW.env; if(m.status==='none'||!d) return E('env');
    const keys=p=>Object.keys(d.sensors).filter(k=>k.startsWith(p+':')&&!/:out$/.test(k));
    const ser=p=>{ const mp=new Map(); keys(p).forEach(k=>d.sensors[k].h.forEach(([b,v])=>{ const e=mp.get(b)||[0,0]; e[0]+=v; e[1]++; mp.set(b,e); })); return [...mp].sort((a,b)=>a[0]-b[0]).map(([b,[s,n]])=>[b,s/n]); };
    const out=d.sensors['env.temp:out'], MET={t:['Хэм','°',ser('env.temp')],h:['Чийг','%',ser('env.hum')],o:['O₂','%',ser('env.o2')]};
    const av=Object.keys(MET).filter(k=>MET[k][2].length); if(!av.length) return E('env'); const k=av.includes(envMet)?envMet:av[0], [,u,s]=MET[k];
    const now=Date.now(), t0=now-24*3600e3, all=s.map(p=>p[1]).concat(k==='t'&&out?out.h.map(p=>p[1]):[]), lo=Math.min(...all)-1, hi=Math.max(...all)+1;
    const path=pts=>pts.filter(p=>p[0]>=t0).map((p,i)=>`${i?'L':'M'}${((p[0]-t0)/(now-t0)*100).toFixed(2)} ${(8+(1-(p[1]-lo)/(hi-lo))*84).toFixed(2)}`).join('');
    const cur=s[s.length-1][1], r1=v=>k==='o'?v.toFixed(1):String(Math.round(v));
    return `<div class="c-env c-e3"><div class="etop"><div class="now">${fmtT(r1(cur))}${u}<small>${k==='t'&&fresh(out)?`гадна ${fmtT(Math.round(out.v))}°`:'хашаанд'}</small></div>
      <div class="ix-tabs" role="group" aria-label="Хэмжигдэхүүн">${av.map(x=>`<button data-ix data-met="${x}" aria-pressed="${x===k}">${MET[x][0]}</button>`).join('')}</div></div>
      <div class="ch"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="l1 hist" d="${path(s)}"/>${k==='t'&&out?`<path class="l2 hist" d="${path(out.h)}"/>`:''}</svg>
      <div class="ax"><span>−24ц</span><span>−12ц</span><span>Одоо</span></div></div></div>`; };
  /* gps card: the collars' last positions over satellite tiles of their own area */
  ART.gps=m=>{ const l=gpsList(); if(!l.length) return E('gps');
    const pts=l.map(c=>{ const f=c.fixes[c.fixes.length-1]; return {c,lat:f[1],lng:f[2]}; }), lat0=pts.reduce((a,p)=>a+p.lat,0)/pts.length, lng0=pts.reduce((a,p)=>a+p.lng,0)/pts.length;
    const MLA=111320, MLN=111320*Math.cos(lat0*Math.PI/180), X=p=>(p.lng-lng0)*MLN, Y=p=>(lat0-p.lat)*MLA;
    const xs=pts.map(X), ys=pts.map(Y); let x0=Math.min(...xs), x1=Math.max(...xs), y0=Math.min(...ys), y1=Math.max(...ys);
    let w=Math.max(x1-x0,300), h=Math.max(y1-y0,200); const pad=Math.max(w,h)*0.18; w+=2*pad; h+=2*pad; if(w/h<1.5) w=h*1.5; else h=w/1.5;
    const cx=(x0+x1)/2, cy=(y0+y1)/2; x0=cx-w/2; y0=cy-h/2;
    let z=17; while(z>3&&w/(40075016*Math.cos(lat0*Math.PI/180)/2**z)>5) z--; const n=2**z;
    const tx=lng=>(lng+180)/360*n, ty=lat=>{ const r=lat*Math.PI/180; return (1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*n; };
    const lngOf=x=>x/n*360-180, latOf=y=>Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI;
    let img=''; for(let ix=Math.floor(tx(lng0+x0/MLN));ix<=Math.floor(tx(lng0+(x0+w)/MLN));ix++) for(let iy=Math.floor(ty(lat0-y0/MLA));iy<=Math.floor(ty(lat0-(y0+h)/MLA));iy++){
      const mx=(lngOf(ix)-lng0)*MLN, my=(lat0-latOf(iy))*MLA, mw=(lngOf(ix+1)-lngOf(ix))*MLN, mh=(latOf(iy)-latOf(iy+1))*MLA;
      img+=`<image href="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${iy}/${ix}" x="${mx.toFixed(1)}" y="${my.toFixed(1)}" width="${(mw+1).toFixed(1)}" height="${(mh+1).toFixed(1)}" preserveAspectRatio="none"/>`; }
    const r=w/90, per={}; pts.forEach(p=>{ const k=HERD_N[p.c.herd]||p.c.herd; per[k]=(per[k]||0)+1; });
    return `<div class="c-gps"><svg viewBox="${x0.toFixed(0)} ${y0.toFixed(0)} ${w.toFixed(0)} ${h.toFixed(0)}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect x="${x0-w}" y="${y0-h}" width="${w*3}" height="${h*3}" fill="#7D8460"/>${img}
      <g class="hd">${pts.map(p=>`<circle cx="${X(p).toFixed(1)}" cy="${Y(p).toFixed(1)}" r="${r.toFixed(1)}" fill="${HERD_COL[p.c.herd]||'#fff'}" style="stroke-width:${(r/3).toFixed(1)}" data-tip2="${esc(p.c.animalTag||p.c.serial)} · ${hhmm(new Date(p.c.fixes[p.c.fixes.length-1][0]))}"/>`).join('')}</g></svg>
      <div style="position:absolute;left:10px;top:10px;display:flex;gap:6px;flex-wrap:wrap;z-index:3">${Object.entries(per).map(([k,v])=>`<span style="font:600 11.5px 'Golos Text',sans-serif;color:#fff;background:rgba(8,14,24,.55);border-radius:999px;padding:3px 8px">${esc(k)} ${v}</span>`).join('')}</div></div>`; };
  /* the grid header: the farm's own figures, no weather source */
  renderKPIs=function(){ const n={ok:0,warn:0,alarm:0}; MODULES.forEach(m=>{ if(n[m.status]!==undefined) n[m.status]++; }); const act=MODULES.filter(m=>m.status!=='off').length, prob=n.warn+n.alarm;
    const firstBad=MODULES.find(m=>m.status==='alarm')||MODULES.find(m=>m.status==='warn'), env=MODSUM.env&&MODSUM.env.big, o=outT();
    document.getElementById('kpis').innerHTML=(o!=null?`<div class="kpi"><small>Гадна хэм</small><b class="cold">${fmtT(o)}°C</b></div>`:'')+(env?`<div class="kpi"><small>Хашаанд</small><b>${env}C</b></div>`:'')+
      `<div class="kpi"><small>Мал</small><b>${fmtN(ST.herd)}</b></div><div class="kpi"><small>Модуль хэвийн</small><b class="${prob?'':'good'}">${n.ok} / ${act}</b></div>
      <button class="kpi btn" ${firstBad?`data-go="${firstBad.id}"`:''}><small>Асуудал</small><b class="${n.alarm?'bad':n.warn?'amb':'good'}">${prob?prob+(n.alarm?' аюул':' анхааруулга'):'Байхгүй'}</b></button>
      <div class="kpi"><small>Gateway</small><b class="${ST.offline?'amb':'good'}">${ST.offline?(ST.neverSeen?'Холбогдоогүй':'Тасарсан'):'Холбогдсон'}</b></div>`; };
  { const _rp=renderPanels; renderPanels=function(){ _rp(); MODULES.forEach(m=>{ if(m.status!=='none') return; const el=document.getElementById('ln-'+m.id); if(el) el.textContent=NONE_LINE[m.id]||''; }); }; }

  /* ---- alerts: what the farm's sensors and cameras actually said ---- */
  const srvAlert=mod=>alerts.find(a=>a.module===mod);
  legacySub=function(x){ const s=srvAlert(x.mod);
    if(x.mod==='water') return s?s.detail:`Усны сав ${pct()}%`;
    if(x.mod==='fence') return s?s.detail:`Хүчдэл ${kvTx()} кВ`;
    if(x.mod==='camera') return CAMALARM?`${CAMALARM.cam?CAMALARM.cam+', ':''}${hhmm(new Date(CAMALARM.ts))}${CAMALARM.confidence?`, ${CAMALARM.confidence}% магадлалтай`:''}`:'';
    if(x.mod==='feed') return `${ST.hayDays} хоногийн өвс үлдлээ`; return ''; };
  alertFor=function(m){ if(m.status!=='alarm'&&m.status!=='warn') return null; let t=null;
    if(m.id==='water') t=[m.status==='alarm'?'Усны сав хоосорч байна':'Ус багасч байна',legacySub({mod:'water'})];
    if(m.id==='fence') t=['Хашааны хүчдэл буурсан',legacySub({mod:'fence'})];
    if(m.id==='camera') t=[CAMALARM?CAMALARM.text:'Камерын дохио',legacySub({mod:'camera'})];
    if(m.id==='feed') t=[m.status==='alarm'?'Өвс дуусах дөхлөө':'Өвсний нөөц багасаж байна',legacySub({mod:'feed'})];
    if(!t) return null; const s=srvAlert(m.id); return {title:t[0],sub:t[1],time:hhmm(s?new Date(s.startedAt):ST.since[m.id]||new Date())}; };
  { const _aa=activeAlerts; activeAlerts=function(){ return _aa().map(x=>{ if(x.iss&&x.iss.legacy){ const s=srvAlert(x.m.id);
      if(x.m.id==='camera'&&CAMALARM) x.a.title=CAMALARM.text; if(s) x.a.time=hhmm(new Date(s.startedAt)); else if(x.m.id==='camera'&&CAMALARM) x.a.time=hhmm(new Date(CAMALARM.ts)); } return x; }); }; }
  whenTx=function(m){ if(m.id==='feed') return `${ST.hayDays} хоногийн дотор`; return m.status==='alarm'?'Одоо':'Өнөөдөр'; };
  VIZ_CAP.camera='Камер'; VIZ_CAP.fence='Хашаа';
  ISSUE_ACT.fence=['Хашааг харах',()=>goModule('fence')]; ISSUE_ACT.camera=['Камер харах',()=>goModule('camera')]; ISSUE_ACT.feed=['Нөөц харах',()=>goModule('feed')];
  NEXT.water=[{l:'Насосыг алсаас асаах',ctl:true,c:()=>({title:'Насос асаах уу?',lead:'Gateway-д насос асаах команд илгээнэ.',rows:[['Үйлдэл','Насос асаах команд gateway руу очно'],['Үр дүн','Gateway гүйцэтгэсэн эсэхийг мэдэгдэнэ']],ok:'Насос асаах',run:()=>cmd('pump_on')})},
    {l:'Усны савны хуудас нээх',run:()=>goModule('water')}];
  NEXT.fence=[{l:'Цахилгаан хашааны хуудас нээх',run:()=>goModule('fence')}];
  NEXT.camera=[{l:'Камерын хуудас нээх',run:()=>goModule('camera')}];
  ['water','fence','camera','feed'].forEach(k=>Object.defineProperty(AI_HINT,k,{configurable:true,get:()=>({
    water:`Ус ${pct()}%. ${M_('water').status==='alarm'?'Яаралтай дүүргэх хэрэгтэй':'Дүүргэхээр төлөвлөөрэй'}, насосыг алсаас асааж болно.`,
    fence:`Хүчдэл ${kvTx()} кВ. Хашааны утас, энергизаторыг шалгуулна уу.`,
    camera:CAMALARM?`${CAMALARM.cam?CAMALARM.cam+': ':''}${CAMALARM.text}, ${hhmm(new Date(CAMALARM.ts))}. Камерын хуудсаас шалгана уу.`:'Камерын хуудсаас шалгана уу.',
    feed:`${ST.hayDays} хоногийн өвс үлдлээ. Нөөцөө нэмэх хэрэгтэй.`})[k]}));
  resolve=function(id){ ST.ack[id]=true; refresh(); showToast('Тэмдэглэлээ. Мэдрэгч хэвийн болоход дохио өөрөө хаагдана'); };

  /* ---- detail panels ---- */
  const calmFacts=()=>{ const p=[]; if(ST.has&&ST.has.water) p.push(`ус ${pct()}%`); if(MODSUM.feed&&MODSUM.feed.days!=null) p.push(`өвс ${MODSUM.feed.days} хоног`);
    if(ST.has&&ST.has.fence) p.push(`хашаа ${kvTx()} кВ`); p.push(`${fmtN(ST.herd)} толгой мал бүртгэлтэй`); const s=p.join(', '); return s[0].toUpperCase()+s.slice(1)+'.'; };
  const P=(id,lead,r)=>({lead,body:rows(r),action:`${M_(id).name} нээх`});
  Object.assign(DETAIL,{
    water:()=>M_('water').status==='none'?P('water','Усны түвшний мэдрэгч холбогдоогүй байна.',[['Төлөв','Мэдрэгчгүй']]):P('water',`Усны сав ${pct()}%.`,[['Түвшин',pct()+'%',M_('water').status==='ok'?'':M_('water').status],['Анхааруулах',`${TH.wWarn}%-иас доош`],['Аюул',`${TH.wAlarm}%-иас доош`]]),
    fence:()=>M_('fence').status==='none'?P('fence','Хүчдэлийн мэдрэгч холбогдоогүй байна.',[['Төлөв','Мэдрэгчгүй']]):P('fence',ST.fenceFault?'Хүчдэл доод хэмжээнээс бага байна.':'Хүчдэл хэвийн.',[['Хүчдэл',kvTx()+' кВ',ST.fenceFault?'alarm':''],['Доод хүчдэл',`${TH.fMin} кВ`]]),
    gate:()=>P('gate',GATES.length?LINE.gate():'Хаалга бүртгээгүй байна.',GATES.map(g=>[esc(g.full),g.known?(g.open?'Нээлттэй':'Хаалттай'):'Мэдрэгчгүй'])),
    camera:()=>{ const c=camData?camData.cameras:[]; return P('camera',c.length?LINE.camera(M_('camera')):'Камер холбогдоогүй байна.',c.map(k=>[esc(k.name),k.online?'Онлайн':'Салсан'])); },
    registry:()=>P('registry',`Нийт ${fmtN(ST.herd)} толгой мал бүртгэлтэй.`,SPECIES.map(([n,v])=>[n,fmtN(v)]).concat([['Энэ сард бүртгэсэн',String(REG.month)]])),
    env:()=>P('env',MODSUM.env?LINE.env():'Хашааны орчны мэдрэгч холбогдоогүй байна.',MODSUM.env&&MODSUM.env.big?[['Хашаан дотор',MODSUM.env.big+'C']].concat(outT()!=null?[['Гадна',fmtT(outT())+'°C']]:[]):[['Төлөв','Мэдрэгчгүй']]),
    gps:()=>P('gps',gpsList().length?LINE.gps():'GPS хүзүүвч холбогдоогүй байна.',gpsList().length?[['Хүзүүвч',String(gpsList().length)],['Батарей 20%-иас бага',String(gpsList().filter(c=>c.battery<20).length)]]:[['Төлөв','Хүзүүвчгүй']]),
    feed:()=>P('feed',MODSUM.feed&&MODSUM.feed.days!=null?`Өвсний нөөц ${feedDate(MODSUM.feed.days)} хүртэл хүрнэ.`:'Өвсний нөөц бүртгээгүй байна.',MODSUM.feed&&MODSUM.feed.days!=null?[['Үлдсэн',`${fmtN(Math.round(MODSUM.feed.left))} ${esc(MODSUM.feed.unit)}`],['Хүрэх хугацаа',`${MODSUM.feed.days} хоног`]]:[['Төлөв','Бүртгэлгүй']]),
    drone:()=>P('drone',MODSUM.drone?MODSUM.drone.m:'Дрон холбогдоогүй байна.',[['Төлөв',MODSUM.drone?MODSUM.drone.m:'Холбогдоогүй']]),
    weather:()=>{ const d=MODRAW.env, S=k=>d&&fresh(d.sensors[k])?d.sensors[k].v:null, o=S('env.temp:out'), w=S('env.wind:out'), h=S('env.hum:out');
      return o==null?{lead:'Цаг агаарын мэдээ холбогдоогүй байна. Гадна мэдрэгч холбох эсвэл Хашааны орчин модульд фермийн байршлаа оруулбал урьдчилсан мэдээ модулийн хуудсанд гарна.',body:'',action:'Хашааны орчин нээх',title:'Цаг агаар',status:'none'}
        :{lead:'Фермийн гадна мэдрэгчийн хэмжилт.',body:rows([['Гадна',fmtT(Math.round(o))+'°C']].concat(w!=null?[['Салхи',w.toFixed(0)+' м/с']]:[]).concat(h!=null?[['Чийгшил',Math.round(h)+'%']]:[])),action:'Хашааны орчин нээх',title:'Цаг агаар',status:'ok'}; }});
  pAction.addEventListener('click',e=>{ if(pAction.dataset.id==='weather'){ e.stopImmediatePropagation(); deselect(); openOr('env',null); } },true);
  { const _ai=DETAIL.ai; DETAIL.ai=()=>{ const r=_ai(); r.body=r.body.replace(/<div class="note"><b>Өнөөдөр<\/b>[^<]*<\/div>/,`<div class="note"><b>Өнөөдөр</b>Анхаарах зүйл алга. ${esc(calmFacts())}</div>`)
      .replace('Энэ сард хэдэн мал жин нэмсэн бэ?','Энэ сард хэдэн мал бүртгэсэн бэ?'); return r; }; }
  /* the assistant answers only from the farm's own data */
  pBody.addEventListener('keydown',e=>{ const inp=e.target.closest&&e.target.closest('.ask input'); if(!inp||e.key!=='Enter') return; const q=inp.value.trim().toLowerCase(); if(!q) return;
    const fd=MODSUM.feed; let a;
    if(/өвс|тэжээл/.test(q)) a=fd&&fd.days!=null?`Өвс ${fd.days} хоног, ${feedDate(fd.days)} хүртэл хүрнэ.`:'Өвсний нөөц бүртгээгүй тул тооцох боломжгүй. Тэжээлийн хуудаснаас бүртгэнэ үү.';
    else if(/бүртг|толгой|хэдэн мал/.test(q)) a=`Нийт ${fmtN(ST.herd)} толгой мал бүртгэлтэй, энэ сард ${REG.month} шинээр бүртгэсэн.${SPECIES.length?' '+SPECIES.map(([n,v])=>`${n} ${v}`).join(', ')+'.':''}`;
    else if(/ус/.test(q)) a=ST.has&&ST.has.water?`Усны сав ${pct()}%.`:'Усны түвшний мэдрэгч холбогдоогүй байна.';
    else if(/хашаа|хүчдэл/.test(q)) a=ST.has&&ST.has.fence?`Хашааны хүчдэл ${kvTx()} кВ.`:'Хашааны мэдрэгч холбогдоогүй байна.';
    else a='Энэ асуултад одоогоор хариулж чадахгүй. Ус, өвс, хашаа, бүртгэлийн талаар асууна уу.';
    inp.closest('.ask').insertAdjacentHTML('beforebegin',`<div class="note"><b>${esc(inp.value.trim())}</b>${esc(a)}</div>`); inp.value=''; });
  aiText=function(){ const n=activeAlerts().length;
    document.getElementById('aiSt').textContent=n?`${n} зөвлөгөө`:'Хэвийн';
    document.getElementById('aiNote').textContent=n?'Асуудлуудыг хооронд нь холбож юу хийхийг зөвлөнө.':ST.neverSeen?'Төхөөрөмж холбогдоогүй тул мэдрэгчийн өгөгдөл алга. Gateway-г холбосны дараа зөвлөгөө өгнө.':`Анхаарах зүйл алга. ${calmFacts()}`; };

  /* ---- connection notices and the calm home card ---- */
  renderNext=function(){ const el=document.getElementById('nextCard');
    if(ST.offline){ el.hidden=false; el.className='nextcard off'; el.innerHTML=ST.neverSeen?`<small>Дараагийн алхам</small><b>Төхөөрөмж холбох</b><span>Хот айлын gateway-г Тохиргоо → Төхөөрөмж хэсгээс холбоно уу. Холбосны дараа мэдрэгчийн утга энд гарна.</span>`:`<small>Дараагийн алхам</small><b>Холболтыг шалгах</b><span>Gateway-ийн тэжээл, интернет холболтыг шалгана уу. Өгөгдөл ${agoTx()} өмнөх.</span>`; return; }
    el.hidden=true; };
  renderNet=function(){ const nb=document.getElementById('netbar'); document.body.classList.toggle('offline',!!ST.offline); nb.hidden=!ST.offline;
    if(ST.offline&&ST.neverSeen) nb.innerHTML='<b>Төхөөрөмж холбогдоогүй.</b> Ус, хашаа, өвсний мэдрэгчийн утга gateway холбосны дараа гарна. Gateway-г Тохиргоо → Төхөөрөмж хэсгээс холбоно уу.';
    else if(ST.offline) nb.innerHTML=`<b>Gateway холболт тасарсан.</b> Сүүлд ${whenTs(ST.offSince)}-д шинэчлэгдсэн, ${agoTx()} өмнөх өгөгдөл харагдаж байна.`; };
  { const _rh=renderHome; renderHome=function(list){ _rh(list); if(list.length) return; const h=hwrap.querySelector('.hcalm'); if(!h) return;
      if(ST.offline){ if(!ST.neverSeen){ const sub=h.querySelector('.sub'); if(sub) sub.textContent=`Gateway-ийн тэжээл, интернет холболтыг шалгана уу. Өгөгдөл ${agoTx()} өмнөх.`; } return; }
      h.querySelector('h3').textContent='Анхаарах асуудал алга'; h.querySelector('.sub').textContent=`${calmFacts()} ${hhmm(new Date())}-д шалгасан`; }; }
  { const _r=refresh; refresh=function(){ _r(); if(ST.offline&&!ST.neverSeen) countsEl.innerHTML=`<span class="count">Холболтгүй, ${agoTx()} өмнөх төлөв</span>`;
      const o=outT(), wt=document.getElementById('wxTemp'); if(wt){ wt.hidden=o==null; if(o!=null) wt.textContent=fmtT(o)+'°'; } }; }

  /* ---- store: prices stay, but nothing is billed yet ---- */
  activateModule=function(id){ const m=M_(id); if(!m||isOn(id)) return;
    if(ROLE!=='owner'){ showToast('Модулийг зөвхөн эзэн идэвхжүүлнэ'); return; }
    const p=MOD_PLAN[id]||['—','—'];
    confirmBox({title:`${m.name} модулийг идэвхжүүлэх үү?`,lead:'Идэвхжүүлсний дараа модулийн хуудас нээгдэж, Самбарт нэмэгдэнэ.',
      rows:[['Сарын төлбөр',`${p[0]} (жишээ үнэ). Төлбөр хараахан холбогдоогүй, одоогоор нэхэмжлэл үүсэхгүй`],['Шаардлагатай',`${p[1]}, тусдаа худалдаж авна`]],ok:'Идэвхжүүлэх',
      run:()=>{ if(!settingsEl.hidden) closeSettings(); if(!profileEl.hidden) closeProfile(); moduleOn(id); showToast(`${m.name} модуль идэвхжлээ`); setTimeout(()=>goModule(id,modEl(id)),REDUCED?0:750); }}); };

  /* ---- settings: real members, devices, plan; features that do not exist yet say so ---- */
  let MEMBERS=B.ov.members||[], DEVICES=null;
  const loadMembers=()=>api(`/farms/${farmId}/members`).then(l=>{ MEMBERS=l; if(!settingsEl.hidden&&setCur==='users') renderSettings(); if(!profileEl.hidden&&!pfEdit) renderProfile(); }).catch(()=>{});
  const loadDevices=()=>owner?api(`/farms/${farmId}/devices`).then(l=>{ DEVICES=l; if(!settingsEl.hidden&&setCur==='devices') renderSettings(); }).catch(()=>{}):null;
  const row=(b,s,r)=>`<div class="srow"><div class="t"><b>${b}</b><small>${s}</small></div>${r||''}</div>`;
  const pill=(t,c)=>`<span class="pill${c?' '+c:''}">${t}</span>`;
  const SX={
    notif:(own,dis)=>`<h3>Мэдэгдэл</h3><p class="d">Дохио апп дотор болон самбар дээр гарна. SMS, дуудлагаар мэдэгдэх хараахан холбогдоогүй.</p>
      <div class="sgroup">${[['Хашаа тасрах, хүчдэл буурах','Аюул'],['Ус дуусах','Аюул'],['Камерын илрүүлэлт','Аюул'],['Өвс, тэжээл багасах','Анхааруулга'],['Gateway-н холболт тасрах','Мэдээлэл']]
        .map(([n,l])=>`<div class="srow"><div class="t"><b>${n}</b><small>${l}</small></div><div class="chips3"><label><input type="checkbox" checked disabled> Апп</label><label><input type="checkbox" disabled> SMS</label><label><input type="checkbox" disabled> Дуудлага</label></div></div>`).join('')}</div>`,
    users:(own,dis)=>`<h3>Хэрэглэгч ба эрх</h3><p class="d">Эзэн бүх эрхтэй. Туслах малчин дохиог харж, хүлээн авна.</p>
      <div class="sgroup">${MEMBERS.map(m=>row(esc(m.name)+(m.id===B.me.id?' (Та)':''),esc(m.phone),m.role==='owner'?pill('Эзэн'):(own?`${pill('Туслах малчин','grey')} <button class="sbtn" data-hlrm="${esc(m.id)}">Хасах</button>`:pill('Туслах малчин','grey')))).join('')}</div>
      <div class="sgroup">${row('Шинэ хүн урих','Утасны дугаар, нууц үгээр туслах малчин нэмнэ',`<button class="sbtn pri" data-act="invite" ${dis}>Хүн урих</button>`)}</div>`,
    camps:()=>`<h3>Бууц</h3><p class="d">Улирлын бууц бүртгэх боломж хараахан нэмэгдээгүй.</p><div class="sgroup">${row(esc(B.farm.name),'Одоогийн аж ахуй',pill('Одоо энд'))}</div>`,
    devices:(own,dis)=>{ const cams=camData?camData.cameras:[], col=gpsData||[], gw=DEVICES;
      return `<h3>Төхөөрөмж</h3><p class="d">Gateway, камер, хүзүүвчийн холболт. Шинэ gateway-г токеноор холбоно.</p>
      <div class="sgroup">${!own?row('Gateway','Зөвхөн эзэн харна'):gw==null?row('Gateway','Ачаалж байна…'):gw.length?gw.map(d=>row(esc(d.name),d.lastSeen?`Сүүлд ${whenTs(d.lastSeen)}`:'Хэзээ ч холбогдоогүй',pill(d.lastSeen&&Date.now()-d.lastSeen<15*60000?'Холбогдсон':'Холболтгүй',d.lastSeen&&Date.now()-d.lastSeen<15*60000?'':'grey'))).join(''):row('Gateway','Холбогдоогүй',pill('Байхгүй','grey'))}
        ${cams.map(c=>row(esc(c.name),'Камер',pill(c.online?'Онлайн':'Салсан',c.online?'':'grey'))).join('')}
        ${col.length?row(`GPS хүзүүвч, ${col.length}`,`${col.filter(c=>c.battery<20).length} нь батарей 20%-иас бага`,pill(`${col.filter(c=>c.fixes.length&&Date.now()-c.fixes[c.fixes.length-1][0]<3600e3).length} идэвхтэй`)):''}
        ${row('Шинэ gateway','Холбох токен үүсгэнэ',`<button class="sbtn pri" data-act="pair" ${dis}>Gateway холбох</button>`)}</div>`; },
    plan:(own,dis)=>`<h3>Багц ба төлбөр</h3><p class="d">Үнэ нь жишээ. Төлбөр хараахан холбогдоогүй тул нэхэмжлэл үүсэхгүй.</p>
      <div class="sgroup">${row('Үндсэн: Малын бүртгэл ба AI туслах','Бүх багцад орно',pill('Идэвхтэй'))}
        ${MOD_ORDER.filter(id=>id!=='registry').map(id=>{ const a=isOn(id); return row(M_(id).name,a?'Идэвхтэй':(MOD_PLAN[id]||['—'])[0]+' / сар (жишээ)',a?pill('Идэвхтэй'):`<button class="sbtn pri" data-act="on:${id}" ${dis}>Идэвхжүүлэх</button>`); }).join('')}</div>
      <div class="sgroup">${row('Төлбөр','QPay төлбөр хараахан холбогдоогүй',pill('Холбогдоогүй','grey'))}</div>`,
    security:()=>`<h3>Аюулгүй байдал</h3><p class="d">Утасны дугаар, нууц үгээр нэвтэрнэ.</p>
      <div class="sgroup">${row('PIN код, хоёр шаттай баталгаажуулалт','Хараахан боломжгүй',pill('Удахгүй','grey'))}</div>
      <div class="sgroup">${row('Энэ төхөөрөмж','Одоо идэвхтэй',`<button class="sbtn" data-hlout>Гарах</button>`)}</div>`,
    contacts:()=>`<h3>Яаралтай холбоо</h3><p class="d">Яаралтай холбоо барих хүн бүртгэх боломж хараахан нэмэгдээгүй.</p><div class="sgroup">${row('Бүртгэсэн хүн алга','Малын эмч, хөршийн утсыг удахгүй энд нэмнэ')}</div>`};
  { const _rs=renderSettings; renderSettings=function(){ _rs(); const own=ROLE==='owner', f=SX[setCur]; if(f) smain.innerHTML=`<div>${f(own,own?'':'disabled')}</div>`;
      if(setCur==='users'&&!renderSettings._m){ renderSettings._m=1; loadMembers().finally(()=>{ renderSettings._m=0; }); }
      if(setCur==='devices'&&DEVICES==null) loadDevices(); }; }
  { const _os=openSettings; openSettings=function(sec){ DEVICES=null; _os(sec); }; }
  smain.addEventListener('click',e=>{ const rm=e.target.closest('[data-hlrm]'), out=e.target.closest('[data-hlout]'); if(!rm&&!out) return; e.stopImmediatePropagation();
    if(out){ api('/auth/logout',{method:'POST'}).finally(()=>location.replace('/login')); return; }
    const m=MEMBERS.find(x=>x.id===rm.dataset.hlrm); if(!m) return;
    confirmBox({title:`${m.name}-г хасах уу?`,lead:'Энэ аж ахуйг цаашид харах боломжгүй болно.',rows:[['Хэн',esc(m.name)+', '+esc(m.phone)]],ok:'Хасах',
      run:()=>api(`/farms/${farmId}/members/${encodeURIComponent(m.id)}`,{method:'DELETE'}).then(l=>{ MEMBERS=l; renderSettings(); showToast('Хаслаа'); }).catch(fail)}); },true);
  addEventListener('focus',()=>{ if(!settingsEl.hidden&&setCur==='users') loadMembers(); });

  /* ---- profile: the farm's members, herd, recent registrations ---- */
  SEASONS.forEach(s=>{ s[1]=''; });
  { const _pr=renderProfile; renderProfile=function(){
      TEAM.length=0; MEMBERS.forEach((m,i)=>TEAM.push([esc(m.name),m.role==='owner'?'Эзэн, бүх эрх':'Туслах малчин',m.id===B.me.id?ROLE:'-',['#2F7A4B','#6B5BA8','#B07A1C','#2468B8'][i%4]]));
      _pr(); const st=profileEl.querySelectorAll('.pf-stat');
      if(st[0]){ st[0].querySelector('b').textContent=fmtN(ST.herd); const em=st[0].querySelector('em'); em.textContent=REG.month?`+${REG.month} энэ сард`:'Энэ сард бүртгэлгүй'; }
      if(st[2]){ const h=MEMBERS.filter(m=>m.role!=='owner').length; st[2].querySelector('em').textContent=h?`${h} туслах малчин`:'Туслах малчингүй'; }
      { const mt=profileEl.querySelector('.pf-meta span'); if(mt&&mt.lastChild) mt.lastChild.textContent=B.farm.name; }
      profileEl.querySelectorAll('.pf-farm div').forEach(d=>{ const k=d.querySelector('small'), v=d.querySelector('b'); if(!k||!v) return;
        if(k.textContent==='Холболт') v.textContent=ST.offline?(ST.neverSeen?'Gateway холбогдоогүй':'Тасарсан'):'Gateway холбогдсон';
        if(k.textContent==='Мал') v.textContent=SPECIES.length?SPECIES.map(([n,c])=>`${n} ${c}`).join(' / '):'—'; });
      profileEl.querySelectorAll('.pf-card').forEach(c=>{ const h=c.querySelector('h3'); if(!h) return; const t=h.firstChild&&h.firstChild.textContent;
        if(t==='Багц'){ const r=c.querySelector('.pf-row'); if(r) r.innerHTML='<span>Төлбөр<small>QPay хараахан холбогдоогүй</small></span><b>—</b>'; }
        if(t==='Аюулгүй байдал') c.querySelectorAll('.pf-row').forEach((r,i)=>{ r.innerHTML=i===0?'<span>Нэвтрэлт<small>Утасны дугаар, нууц үг</small></span><span class="pf-role">Идэвхтэй</span>'
          :i===1?'<span>PIN, хоёр шаттай баталгаажуулалт<small>Хараахан боломжгүй</small></span><span class="pf-role">Удахгүй</span>':'<span>Нэвтэрсэн төхөөрөмж<small>Энэ төхөөрөмж</small></span><b>1</b>'; });
        if(t==='Сүүлийн үйл ажиллагаа'&&!c.querySelector('.pf-list li')) c.querySelector('.pf-list').innerHTML='<li><span class="dot2 ok"></span><span class="tx"><b>Үйл ажиллагаа алга</b><small>Мал бүртгэх, дохио хүлээн авахад энд гарна</small></span></li>'; }); }; }

  /* ---- a new farm: the calm card becomes "first steps" until the farm has animals, feed and a gateway ---- */
  { const steps=()=>{ const own=ROLE==='owner', reg=typeof REG!=='undefined'?REG.total:(ST.herd||0);
      const extra=MODULES.filter(m=>isOn(m.id)&&!['registry','feed'].includes(m.id)).length;
      return [
        {k:'registry',t:'Малаа бүртгэх',d:reg?`${reg.toLocaleString('ru-RU')} мал бүртгэлтэй`:'Ээмэг эсвэл RFID-аар',done:reg>0},
        {k:'feed',t:'Тэжээлээ оруулах',d:MODSUM.feed?'Нөөц бүртгэгдсэн':'Өвс, тэжээлийн нөөц',done:!!MODSUM.feed},
        own&&{k:'devices',t:'Gateway холбох',d:ST.neverSeen?'Мэдрэгч, камер, хүзүүвчийн өгөгдөлд':'Холбогдсон',done:!ST.neverSeen},
        own&&{k:'store',t:'Модуль нэмэх',d:extra?`${extra} модуль нэмсэн`:'Ус, хашаа, камер, GPS…',done:extra>0},
      ].filter(Boolean); };
    const go=k=>{ if(k==='devices') openSettings('devices'); else if(k==='store') openStore(); else goModule(k,modEl(k)); };
    const _rh=renderHome; renderHome=function(list){ _rh(list); if(list.length||!ST.neverSeen) return;
      const h=hwrap.querySelector('.hcalm'); if(!h) return; const st=steps(), n=st.filter(x=>x.done).length;
      h.classList.add('hl-start');
      h.querySelector('.when').textContent=`Эхлэх · ${n}/${st.length}`;
      h.querySelector('h3').textContent=n?'Үргэлжлүүлье':'Аж ахуйгаа тохируулъя';
      h.querySelector('.sub').textContent='Эдгээрийг хийсний дараа энд асуудал, мэдрэгчийн утга гарна.';
      const v=h.querySelector('.vit'); v.innerHTML=st.map((x,i)=>`<button type="button" class="hl-step${x.done?' done':''}" data-step="${x.k}"><span class="n">${x.done?'✓':i+1}</span><span class="t"><b>${x.t}</b><small>${x.d}</small></span></button>`).join('');
      if(!v.dataset.hlStep){ v.dataset.hlStep='1'; v.addEventListener('click',e=>{ const b=e.target.closest('[data-step]'); if(b) go(b.dataset.step); }); } }; }

})(); }

refresh();
requestAnimationFrame(frame);
requestAnimationFrame(()=>requestAnimationFrame(()=>{ if(!document.documentElement.classList.contains('hl-deep')) document.documentElement.classList.remove('hl-boot'); }));
}).catch(function(e){ if(e && e.message === 'auth') return; console.error(e);
  document.documentElement.classList.remove('hl-boot'); document.body.insertAdjacentHTML('beforeend', '<div class="hl-boot-err"><b>HerdLink ачаалж чадсангүй.</b><span>' + (e && e.message ? String(e.message).replace(/</g, '&lt;') : '') + '</span><button onclick="location.reload()">Дахин оролдох</button></div>'); });
