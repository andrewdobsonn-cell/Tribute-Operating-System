/* Caregiver Hours — on-leave caregivers must be left out of EVERY happiness
 * metric, not only utilization and the hours gap.
 *
 * Run: node tests/caregiver-hours-onleave.test.js
 *
 * Before the fix a caregiver on leave with 0 hours still landed in the 0-25%
 * bucket, pulled the average down, and counted against the "75%+ of desired
 * hours" goal. The unhappy percentage dropped them from the count but kept
 * them in the denominator. Assertions run against the SHIPPED inline function.
 */
const fs=require('fs'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','caregiver_hours.html'),'utf8');
const m=html.match(/function aggregateGroup\(cgs\)\{[\s\S]*?\n\}\n/);
if(!m){console.log('FAIL: aggregateGroup not found');process.exit(1);}
const aggregateGroup=new Function(m[0]+'\nreturn aggregateGroup;')();

let pass=0,fail=0;
const ok=(n,c,d)=>{if(c){pass++;console.log('  PASS  '+n);}else{fail++;console.log('  FAIL  '+n+(d!==undefined?'  (got '+d+')':''));}};
const cg=(o)=>Object.assign({desiredHrs:40,scheduledHrs:40,happiness:1,bucket:'75-100',onLeave:false},o);
const leave=()=>cg({scheduledHrs:0,happiness:0,bucket:'0-25',onLeave:true});

console.log('\n--- one happy caregiver, one on leave with 0 hours ---');
let a=aggregateGroup([cg(),leave()]);
ok('headcount still shows both',a.total===2,a.total);
ok('one is on leave',a.onLeave===1,a.onLeave);
ok('one is active',a.active===1,a.active);
ok('the 75%+ goal is 100%, not 50%',a.goal75===1,a.goal75);
ok('the on-leave caregiver is not in the 0-25 bucket',a.b0===0,a.b0);
ok('the buckets add up to the active count',a.b0+a.b25+a.b50+a.b75===a.active);
ok('average happiness is 100%',a.avgH===1,a.avgH);
ok('nobody is unhappy',a.unhappy===0&&a.unhappyPct===0,a.unhappyPct);

console.log('\n--- unhappy share uses the same people on top and bottom ---');
a=aggregateGroup([cg(),cg({scheduledHrs:10,happiness:.25,bucket:'25-50'}),leave(),leave()]);
ok('one of two active caregivers is unhappy',a.unhappy===1,a.unhappy);
ok('...which is 50%, not 25%',a.unhappyPct===.5,a.unhappyPct);
ok('goal is 50%',a.goal75===.5,a.goal75);
ok('average happiness covers active only',Math.abs(a.avgH-.625)<1e-9,a.avgH);
ok('utilization and gap are unchanged',a.desired===80&&a.scheduled===50&&a.gap===30);

console.log('\n--- edges ---');
a=aggregateGroup([leave()]);
ok('everyone on leave gives zeros, not NaN',a.goal75===0&&a.avgH===0&&a.unhappyPct===0&&a.util===0);
a=aggregateGroup([]);
ok('empty group gives zeros',a.total===0&&a.goal75===0&&a.avgH===0);
a=aggregateGroup([cg(),cg({scheduledHrs:0,happiness:0,bucket:'0-25'})]);
ok('with nobody on leave the numbers are as before',a.goal75===.5&&a.b0===1&&a.avgH===.5&&a.active===2);

console.log('\n'+pass+' passed, '+fail+' failed');
process.exit(fail?1:0);
