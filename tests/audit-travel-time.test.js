/* Orphaned Travel Time — assertions against the SHIPPED inline script.
 *
 * Run: node tests/audit-travel-time.test.js
 *
 * Covers Megan's two false positives (workbook, Weekly Audit tab):
 *   1. Travel Time between an overnight and a morning Short Hours visit, flagged
 *      across the week boundary because the weekly pull filters on visit START
 *      day and never fetched the overnight.
 *   2. Travel Time bracketed by a visit cancelled inside 24 hours. The caregiver
 *      is still paid for both, so the Travel Time is owed, not orphaned.
 * Both were arithmetically consistent and silently wrong.
 */
const fs=require('fs'),vm=require('vm'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','tribute_audit.html'),'utf8');
const src=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const el=()=>({id:'',value:'',innerHTML:'',textContent:'',style:{},appendChild(){},addEventListener(){},classList:{add(){},remove(){},toggle(){}}});
const ctx={console,Date,Math,JSON,Set,Map,Array,String,Number,Object,Intl,isNaN,parseInt,parseFloat,setTimeout,
  document:{getElementById:el,querySelectorAll:()=>[],querySelector:()=>null,addEventListener(){},createElement:el,body:el()},
  window:{addEventListener(){},location:{search:''}},fetch:async()=>({ok:false}),localStorage:{getItem:()=>null,setItem(){}}};
ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
try{vm.runInContext(src,ctx,{timeout:5000});}catch(e){}

if(typeof ctx.detectOrphanTravelTime!=='function'){
  console.log('FAIL: detectOrphanTravelTime not in scope'); process.exit(1);
}

// Audit week: Sun 2026-08-30 00:00 local through Sat 2026-09-05.
const WEEK = new Date(2026,7,30,0,0,0,0);
const at = (dayOffset,h,m) => new Date(2026,7,30+dayOffset,h,m||0,0,0);

let n=0;
const B=(o)=>Object.assign({_vt:'Short Hours',_cancelled:false,_is_office:false,_cgid:'cg1',
  _cg_name:'Test Caregiver',_geo:'Boston',_cid:'cl1',_bid:'b'+(++n),_pay_h:4,_dur_h:4},o);
const TT=(s,e)=>B({_vt:'Travel Time',_start:s,_end:e,_pay_h:0.5,_dur_h:0.5});
const V=(s,e,o)=>B(Object.assign({_start:s,_end:e},o||{}));
const run=(bk)=>ctx.detectOrphanTravelTime(bk,WEEK);

let pass=0,fail=0;
const t=(name,cond)=>{cond?pass++:(fail++,console.log('  FAIL: '+name));};

// --- baseline: the check still works ---
t('properly bracketed Travel Time is not flagged',
  run([V(at(3,8,0),at(3,9,0)), TT(at(3,9,0),at(3,9,30)), V(at(3,10,0),at(3,14,0))]).length===0);

t('a lone Travel Time with nothing around it is flagged',
  run([TT(at(3,9,0),at(3,9,30))]).length===1);

t('mid-week, no visit before but one after, is still flagged',
  run([TT(at(3,9,0),at(3,9,30)), V(at(3,10,0),at(3,14,0))]).length===1);

t('mid-week missing-prior names the right reason',
  /no visit before/.test(run([TT(at(3,9,0),at(3,9,30)), V(at(3,10,0),at(3,14,0))])[0]['Why Orphaned']));

t('a visit after is required too (missing next is flagged)',
  run([V(at(3,8,0),at(3,9,0)), TT(at(3,9,0),at(3,9,30))]).length===1);

// --- fix 1: window-edge blindness on the prior side (the overnight case) ---
// The Sat-night overnight that ends Sun 07:00 was never fetched, so it is absent
// from the array entirely — exactly what the page sees.
t('day-1 Travel Time with an unseeable overnight before it is NOT flagged',
  run([TT(at(0,7,0),at(0,7,30)), V(at(0,8,0),at(0,12,0))]).length===0);

t('the blind-prior guard does not extend past the first day',
  run([TT(at(1,7,0),at(1,7,30)), V(at(1,8,0),at(1,12,0))]).length===1);

t('day-1 Travel Time with nothing after it is still flagged',
  run([TT(at(0,7,0),at(0,7,30))]).length===1);

t('day-1 flag with no next names the next side, not the prior',
  /no visit after/.test(run([TT(at(0,7,0),at(0,7,30)), V(at(0,5,0),at(0,7,0))])[0]['Why Orphaned']));

// --- fix 2: a late cancellation still pays, so it still brackets ---
t('a cancelled-but-PAID visit before still brackets the Travel Time',
  run([V(at(3,5,0),at(3,9,0),{_cancelled:true,_pay_h:4}), TT(at(3,9,0),at(3,9,30)),
       V(at(3,10,0),at(3,14,0))]).length===0);

t('a cancelled-but-PAID visit after also brackets it',
  run([V(at(3,8,0),at(3,9,0)), TT(at(3,9,0),at(3,9,30)),
       V(at(3,10,0),at(3,14,0),{_cancelled:true,_pay_h:4})]).length===0);

t('a cancelled visit with NO pay does not bracket (still flagged)',
  run([V(at(3,5,0),at(3,9,0),{_cancelled:true,_pay_h:0}), TT(at(3,9,0),at(3,9,30)),
       V(at(3,10,0),at(3,14,0))]).length===1);

t('a cancelled Travel Time is never itself reported',
  run([B({_vt:'Travel Time',_start:at(3,9,0),_end:at(3,9,30),_cancelled:true,_pay_h:0})]).length===0);

// --- guards that must not have regressed ---
t('unassigned Travel Time is skipped (no caregiver to bracket against)',
  run([TT(at(3,9,0),at(3,9,30)),''].slice(0,1).map(x=>Object.assign(x,{_cgid:''}))).length===0);

t('Time Off before it does not count as a bracketing visit',
  run([V(at(3,5,0),at(3,9,0),{_vt:'Time Off'}), TT(at(3,9,0),at(3,9,30)),
       V(at(3,10,0),at(3,14,0))]).length===1);

t('another caregiver\'s visit does not bracket it',
  run([V(at(3,5,0),at(3,9,0),{_cgid:'cg2'}), TT(at(3,9,0),at(3,9,30)),
       V(at(3,10,0),at(3,14,0),{_cgid:'cg2'})]).length===1);

t('rows carry the ids the Viv deep links need',
  (r=>r._cgid==='cg1'&&r._cid==='cl1'&&!!r._bid)(run([TT(at(3,9,0),at(3,9,30))])[0]));

t('without an auditStart the blind guard is inert (old behaviour)',
  ctx.detectOrphanTravelTime([TT(at(0,7,0),at(0,7,30)), V(at(0,8,0),at(0,12,0))], null).length===1);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
