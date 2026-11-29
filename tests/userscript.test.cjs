'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const src=fs.readFileSync('chartmentor.user.js','utf8');
new vm.Script(src,{filename:'chartmentor.user.js'});
assert(src.includes('// @version      3.2.0'));
assert(src.includes('// @updateURL    https://raw.githubusercontent.com/Jang-JuHyuk/chartmentor-userscript/main/chartmentor.user.js'));
assert(src.includes("const BRIDGE_URL='http://127.0.0.1:8765/api/sync/push';"));
assert(src.includes("void runLatestCollection(5,false);"));
assert(src.includes("try{await runLatestCollection(5,true);}"));
const start=src.indexOf('  async function runLatestCollection(');
const end=src.indexOf('  let dailyTickRunning=false;',start);
assert(start>0&&end>start);
const fn=src.slice(start,end);
assert(!fn.includes('GM_setValue(SERVER_PROGRESS_KEY,'),'Latest sync must preserve manual history');
const names='location console serverIndexer hasKnownServerId serverRecord saveServerRecord getServerPage progressLabel SERVER_PACE sleep queueBridgeRecords flushBridge GM_getValue GM_setValue BRIDGE_PAIR_KEY BRIDGE_PENDING_KEY DAILY_RESULT_KEY AUTO_SYNC_PAUSE_KEY refreshDailyStatus refresh fillPicker activity imageRepairBusy'.split(' ');
const runtime=['let serverBusy=false,serverStop=false;',
  'const {'+names.join(',')+'}=env;',fn,'return runLatestCollection;'].join('\n');
const factory=new Function('env',runtime);
function envFor(pages,known=[],opts={}){
 const store=new Map([['pair','dummy'],['history',{phase:'history',cursor:'old_cursor'}]]);
 const calls=[],sent=[];let pending=[];
 const e={
  location:{hostname:'chartmentor.net'},console:{warn:()=>{}},
  serverIndexer:()=>({byId:new Map(known.map(id=>[id,true]))}),
  hasKnownServerId:(id,index)=>index.byId.has(id),
  serverRecord:msg=>msg.author==='최영현'?{messageId:msg.id,author:msg.author,text:'test'}:null,
  saveServerRecord:(r,index)=>{index.byId.set(r.messageId,true);return 'added';},
  getServerPage:async(cursor)=>{calls.push(cursor);const p=pages.get(cursor??'root');if(p instanceof Error)throw p;if(!p)throw Error('unexpected cursor');return p;},
  progressLabel:()=>{},SERVER_PACE:0,sleep:async()=>{},
  queueBridgeRecords:records=>{pending.push(...records);},
  flushBridge:async(kind,status,count)=>{sent.push({kind,status,count,records:pending.length});if(opts.bridgeFail)throw Error('offline');pending=[];return true;},
  GM_getValue:(k,d)=>k==='pending'?pending:(store.has(k)?store.get(k):d),
  GM_setValue:(k,v)=>store.set(k,v),
  BRIDGE_PAIR_KEY:'pair',BRIDGE_PENDING_KEY:'pending',DAILY_RESULT_KEY:'result',AUTO_SYNC_PAUSE_KEY:'pause',
  refreshDailyStatus:()=>{},refresh:()=>{},fillPicker:()=>{},activity:{textContent:''},imageRepairBusy:false
 };
 return {run:factory(e),store,calls,sent,pending:()=>pending.length};
}
const msg=id=>({id,author:'최영현'});
(async()=>{
 let m=envFor(new Map([['root',{messages:[msg('new'),msg('old')],has_more:true,next_cursor:'p2'}]]),['old']);
 await m.run(5,true);
 assert.equal(m.calls.length,1);
 assert.equal(m.store.get('result').newTeacher,1);
 assert.equal(m.store.get('result').learnerComplete,true);
 assert.equal(m.store.get('history').cursor,'old_cursor');

 const five=new Map();
 for(let n=1;n<=5;n++)five.set(n===1?'root':'p'+n,{messages:[msg('m'+n)],has_more:true,next_cursor:'p'+(n+1)});
 m=envFor(five);await m.run(5,true);
 assert.equal(m.calls.length,5);
 assert.equal(m.store.get('result').reasonCode,'page_limit');
 assert.equal(m.sent[0].status,'partial');

 m=envFor(new Map([['root',new Error('HTTP 429')]]));
 await m.run(5,true);
 assert.equal(m.calls.length,1);
 assert.equal(m.store.get('result').reasonCode,'rate_limit');

 m=envFor(new Map([['root',{messages:[msg('new')],has_more:false}]]),[],{bridgeFail:true});
 await m.run(5,true);
 assert.equal(m.pending(),1);
 assert.equal(m.store.get('result').reasonCode,'bridge_error');

 m=envFor(new Map([['root',{messages:[msg('old')],has_more:true,next_cursor:'p2'}]]),['old']);
 await m.run(5,true);
 assert.equal(m.store.get('result').newTeacher,0);
 assert.equal(m.store.get('result').learnerComplete,true);

 m=envFor(new Map([['root',{messages:[msg('old')],has_more:false}]]),['old']);
 await m.run(5,false);
 assert.equal(m.store.has('result'),false);
 assert.equal(m.sent[0].kind,'manual_chat');
 console.log('6 isolated behavior tests passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
