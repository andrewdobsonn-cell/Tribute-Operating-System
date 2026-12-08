/* Caregiver Supply Map — drive times must land on the right caregiver's card.
 *
 * Run: node tests/supply-map-drive-times.test.js
 *
 * fetchDriveTimes painted results by list position (dt-0, dt-1, ...) and never
 * dropped an older request. If the list was re-rendered while a request was in
 * flight, the late answer was written onto whoever now sat at that position.
 * Results are now keyed by caregiver ID and a superseded request paints
 * nothing. Assertions run against the SHIPPED inline script; names are made up.
 */
const fs=require('fs'),vm=require('vm'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','caregiver_supply_map.html'),'utf8');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const src=scripts.sort((a,b)=>b.length-a.length)[0];

const els={};
const mk=id=>({id,value:'',innerHTML:'',textContent:'',title:'',style:{},attrs:{},children:[],
  getAttribute(k){return this.attrs[k]!==undefined?this.attrs[k]:null;},setAttribute(k,v){this.attrs[k]=v;},
  appendChild(){},removeChild(){},addEventListener(){},classList:{add(){},remove(){},toggle(){}}});
const ctx={console,Date,Math,JSON,Set,Map,Array,String,Number,Object,Promise,isNaN,isFinite,parseInt,parseFloat,
  setTimeout,clearTimeout,
  document:{getElementById:id=>els[id]||null,querySelectorAll:()=>[],querySelector:()=>null,addEventListener(){},
    createElement:()=>mk(''),body:mk('body')},
  localStorage:{getItem:()=>null,setItem(){},removeItem(){}},sessionStorage:{getItem:()=>null,setItem(){},removeItem(){}},
  navigator:{},location:{search:'',hash:'',href:''},fetch:async()=>({ok:false})};
ctx.window=ctx;ctx.globalThis=ctx;ctx.addEventListener=()=>{};vm.createContext(ctx);
try{vm.runInContext(src,ctx,{timeout:5000});}catch(e){}
for(const fn of ['fetchDriveTimes','paintDrive','driveLabel','_dkey']){
  if(typeof ctx[fn]!=='function'){console.log('FAIL: '+fn+' not in scope');process.exit(1);}
}
// Top-level setup may stop early without a real browser; make sure the bits
// the drive-time code needs exist, then take control of the network call.
vm.runInContext('if(typeof driveCache==="undefined"||!driveCache)driveCache={};'
  +'if(typeof DRIVE_TOP_N==="undefined"||!DRIVE_TOP_N)DRIVE_TOP_N=30;'
  +'if(typeof API==="undefined"||!API)API="https://example.invalid/api";'
  +'if(typeof esc!=="function")esc=function(s){return String(s);};',ctx);

let pending=[];
ctx._authFetch=(url,opts)=>new Promise(resolve=>pending.push({body:JSON.parse(opts.body),
  answer:secs=>resolve({ok:true,json:async()=>({durations:[secs]})})}));
vm.runInContext('_authFetch=globalThis._authFetch;',ctx);
const setClient=(lat,lng)=>vm.runInContext('clientLat='+lat+';clientLng='+lng+';driveCache={};',ctx);
const flush=()=>new Promise(r=>setTimeout(r,5));
const cg=(id,lat)=>({cg:{id,name:'Caregiver '+id,lat,lng:-71,_geoReal:true},miles:1});
const A=cg('cgA',42.10),B=cg('cgB',42.20),C=cg('cgC',42.30);
// Cards as the page draws them: one element per caregiver, keyed by ID. The
// position-keyed ids the old code used are present too, so a paint that still
// goes by position is caught rather than silently missed.
const cards=list=>{for(const k of Object.keys(els))delete els[k];
  list.forEach((x,i)=>{const byId=mk('dt-'+x.cg.id);byId.attrs['data-miles']='1.0 mi';byId.who=x.cg.id;els[byId.id]=byId;
    const byPos=mk('dt-'+i);byPos.attrs['data-miles']='1.0 mi';byPos.who=x.cg.id;els[byPos.id]=byPos;});};
const shown=id=>{const m=/(\d+) min drive/.exec((els['dt-'+id]||{}).innerHTML||'');return m?Number(m[1]):null;};
const anyPositional=()=>Object.keys(els).filter(k=>/^dt-\d+$/.test(k)&&els[k].innerHTML);

let pass=0,fail=0;const t=(n,c,d)=>{if(c){pass++;console.log('  PASS  '+n);}else{fail++;console.log('  FAIL  '+n+(d!==undefined?'  (got '+d+')':''));}};

(async()=>{
  console.log('\n--- the card template and the painter agree on the key ---');
  t('cards are keyed by caregiver ID, not list position',/id="dt-'\+esc\((cg|x\.cg)\.id\)/.test(html)&&!/id="dt-'\+idx\+/.test(html));

  console.log('\n--- a single request paints by caregiver ID ---');
  setClient(42,-71);pending=[];cards([A,B]);
  ctx.fetchDriveTimes([A,B]);await flush();
  t('one request went out for two caregivers',pending.length===1&&pending[0].body.locations.length===3);
  pending[0].answer([600,1500]);await flush();
  t('cgA shows 10 min',shown('cgA')===10,shown('cgA'));
  t('cgB shows 25 min',shown('cgB')===25,shown('cgB'));
  t('nothing was painted by list position',anyPositional().length===0,anyPositional().join(','));

  console.log('\n--- the list changes while a request is in flight ---');
  setClient(42,-71);pending=[];cards([A,B]);
  ctx.fetchDriveTimes([A,B]);await flush();          // request 1: A at 0, B at 1
  cards([B,C]);                                       // re-render: B at 0, C at 1
  ctx.fetchDriveTimes([B,C]);await flush();          // request 2
  t('two requests are in flight',pending.length===2,pending.length);
  pending[0].answer([600,1500]);await flush();        // request 1 answers late
  t('the late answer did not put cgA’s 10 min on cgB’s card',shown('cgB')!==10,shown('cgB'));
  t('the late answer painted nothing on cgC',shown('cgC')===null,shown('cgC'));
  t('still nothing painted by position',anyPositional().length===0,anyPositional().join(','));
  pending[1].answer([1500,2400]);await flush();       // request 2 answers
  t('cgB shows its own 25 min',shown('cgB')===25,shown('cgB'));
  t('cgC shows its own 40 min',shown('cgC')===40,shown('cgC'));

  console.log('\n--- the client changes while a request is in flight ---');
  setClient(42,-71);pending=[];cards([A]);
  ctx.fetchDriveTimes([A]);await flush();            // asked from the first client
  vm.runInContext('clientLat=41.5;clientLng=-70.5;',ctx);cards([A]);
  ctx.fetchDriveTimes([A]);await flush();            // asked again from the second
  pending[0].answer([600]);await flush();             // first client's answer, late
  t('the old client’s drive time is not shown',shown('cgA')===null,shown('cgA'));
  t('...and is not cached against the new client',
    vm.runInContext('driveCache[_dkey(41.5,-70.5,42.10,-71)]',ctx)===undefined);
  pending[1].answer([3000]);await flush();
  t('the new client’s 50 min is shown',shown('cgA')===50,shown('cgA'));

  console.log('\n'+pass+' passed, '+fail+' failed');
  process.exit(fail?1:0);
})();
