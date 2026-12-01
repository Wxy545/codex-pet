import {createHash,randomUUID} from 'node:crypto';
import {existsSync,lstatSync,readFileSync,writeFileSync,renameSync,unlinkSync,realpathSync} from 'node:fs';
import {createRequire} from 'node:module';
import {basename,dirname,isAbsolute,join,relative,sep} from 'node:path';

const text=(v,max=120)=>typeof v==='string'?v.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,max):'';
const identity=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/.test(v);
const states=['thinking','working','waiting','result','success','error','cancelled','unknown'],active=s=>['thinking','working','waiting','result'].includes(s);
const inside=(root,file)=>{const r=relative(root,file);return!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep);};
const fail=code=>{throw Error(code);};
/** 登记真实逐轮元数据；不读取消息、命令参数、思考、账号或完整日志。 */
export function createNativeTaskStore({saved=[],now=Date.now,persist=()=>{},locale='en'}={}){
 if(!Array.isArray(saved)||saved.length>256)fail('native-task-storage');const rows=new Map(),current=new Map(),titles=new Map(),navigation=new Map();let revision=0,storage='ready';
 const publicRow=row=>({id:row.id,title:row.title,project:row.project,state:row.state,active:row.active,model:row.model,provider:row.provider,effort:row.effort,modelSource:row.modelSource,effortSource:row.effortSource,phase:row.phase,startedAt:row.startedAt,updatedAt:row.updatedAt,lastKnown:row.lastKnown===true,subtask:row.subtask===true,attention:row.attention,snoozedUntil:row.snoozedUntil??null});
 for(const value of saved){if(!value||!/^[a-f0-9]{64}$/.test(value.id)||!identity(value.sessionId)||!Number.isSafeInteger(value.turn)||!states.includes(value.state)||!Number.isFinite(value.updatedAt)||!Number.isFinite(value.startedAt))fail('native-task-storage');rows.set(value.id,{...value,...publicRow(value),title:text(value.title),project:text(value.project),model:text(value.model,100)||null,provider:text(value.provider,100)||null,effort:text(value.effort,40)||null,active:false,lastKnown:true});}
 function changed(){revision++;try{persist([...rows.values()]);storage='ready';}catch{storage='unavailable';}}
 function find(session){const id=String(session?.header?.id??session?.id??'');if(!identity(id))return null;return{id,row:rows.get(current.get(id))};}
 function start(session,event){const found=find(session),turn=event.data?.turn;if(!found||!Number.isSafeInteger(turn)||turn<0||!Number.isSafeInteger(event.seq)||event.seq<0||found.row&&event.seq<found.row.seq)return null;const id=createHash('sha256').update(found.id+'\0'+turn).digest('hex');let row=rows.get(id);if(row){current.set(found.id,id);return row;}if(found.row?.active){found.row.active=false;found.row.state='result';found.row.phase='continued';found.row.updatedAt=now();if(found.row.attention==='pending'&&found.row.snoozedUntil==null)found.row.attention='none';}if(rows.size>=256){const old=[...rows.values()].filter(r=>!r.active&&r.attention!=='pending'&&r.attention!=='snoozed').sort((a,b)=>a.updatedAt-b.updatedAt)[0];if(!old)return null;rows.delete(old.id);}const cwd=session.header?.cwd;row={id,sessionId:found.id,turn,seq:event.seq,title:titles.get(found.id)||(locale==='zh-CN'?'Harness 会话':'Harness conversation'),project:typeof cwd==='string'?text(cwd.split(/[\\/]/).filter(Boolean).at(-1)):null,state:'thinking',active:true,model:null,provider:null,effort:null,modelSource:'unknown',effortSource:'unknown',phase:'thinking',startedAt:now(),updatedAt:now(),lastKnown:false,subtask:session.header?.origin==='subagent',attention:'none',snoozedUntil:null};rows.set(id,row);current.set(found.id,id);return row;}
 function observe(session,event){if(!event||typeof event.type!=='string')return;const found=find(session);if(!found)return;if(event.type==='session/title'){const title=text(event.data?.title);if(title){titles.set(found.id,title);let dirty=false;for(const row of rows.values())if(row.sessionId===found.id&&row.title!==title){row.title=title;dirty=true;}if(dirty)changed();}return;}let row=found.row;if(event.type==='turn/start'){row=start(session,event);if(row)changed();return;}if(!row||!Number.isSafeInteger(event.seq)||event.seq<row.seq||event.data?.turn!==undefined&&event.data.turn!==row.turn)return;
  if(event.type==='request/header'){const config=event.data?.header?.config;if(!config||!text(config.model,100)||!text(config.provider,100))return;row.model=text(config.model,100);row.provider=text(config.provider,100);row.effort=text(config.reasoningEffort,40)||null;row.modelSource='request/header';row.effortSource=row.effort?(event.data.header.adapterDefaults?.reasoningEffort===true?'adapter-default':'request/header'):'unknown';}
  else if(event.type==='assistant/message'){const source=event.data?.message?.source;if(!source||!text(source.model,100)||!text(source.provider,100))return;if(row.model!==text(source.model,100)||row.provider!==text(source.provider,100)){row.effort=null;row.effortSource='unknown';}row.model=text(source.model,100);row.provider=text(source.provider,100);row.modelSource='assistant/message';}
  else return;row.seq=event.seq;row.updatedAt=now();row.lastKnown=false;changed();
 }
 function transition(session,event,next){if(event?.type==='turn/start'&&!find(session)?.row)observe(session,event);const row=find(session)?.row;if(!row||!Number.isSafeInteger(event.seq)||event.seq<row.seq||event.data?.turn!==undefined&&event.data.turn!==row.turn)return false;let state=states.includes(next)?next:null;if(event.type==='turn/end'&&!state)state=event.data?.reason?.kind==='aborted'?'cancelled':'unknown';if(!state)return false;const before=row.state;row.state=state;row.active=active(state);row.seq=event.seq;row.updatedAt=now();row.lastKnown=false;row.phase=event.type==='tool/call'?/bash|pwsh|terminal|shell/i.test(String(event.data?.name??''))?'command':/mcp/i.test(String(event.data?.name??''))?'mcp':'tool':state==='waiting'?'confirmation':state==='success'?'complete':state;if(['waiting','success','error'].includes(state)&&before!==state){row.attention='pending';row.snoozedUntil=null;}else if(before==='waiting'&&state!=='waiting'){row.attention='none';row.snoozedUntil=null;}changed();return true;}
 function state(){const stamp=now(),items=[...rows.values()].sort((a,b)=>Number(b.state==='waiting')-Number(a.state==='waiting')||Number(b.active)-Number(a.active)||b.updatedAt-a.updatedAt||b.startedAt-a.startedAt).map(row=>({...publicRow(row),elapsedMs:Math.max(0,(row.active?stamp:row.updatedAt)-row.startedAt)}));return{ok:true,revision,locale,storage,items,activeCount:items.filter(r=>r.active).length,pendingCount:items.filter(r=>r.attention==='pending'||r.attention==='snoozed'&&r.snoozedUntil<=stamp).length};}
 function attend({id,action,until}={}){const row=rows.get(id);if(!row||!['read','pending','snooze'].includes(action))fail('native-task-action');if(action==='snooze'&&(!Number.isFinite(until)||until<=now()||until-now()>30*86400000))fail('native-task-action');row.attention=action==='snooze'?'snoozed':action;row.snoozedUntil=action==='snooze'?until:null;changed();return state();}
 function prune(){for(const [id,item]of navigation)if(item.expires<now())navigation.delete(id);}
 function open(id){const row=rows.get(id);if(!row)fail('native-task-action');prune();if(navigation.size>=8)fail('native-task-busy');const ticket=randomUUID();navigation.set(ticket,{ticket,sessionId:row.sessionId,state:'pending',expires:now()+8000});return{ticket,state:'pending'};}
 function nextNavigation(){prune();const item=[...navigation.values()].find(row=>row.state==='pending');return item?{ticket:item.ticket,sessionId:item.sessionId}:null;}
 function settleNavigation({ticket,ok}={}){const item=navigation.get(ticket);if(!item||item.expires<now()||item.state!=='pending'||typeof ok!=='boolean')return false;item.state=ok?'accepted':'failed';delete item.sessionId;return true;}
 function navigationStatus(ticket){const item=navigation.get(ticket);return{state:!item||item.expires<now()?'unavailable':item.state};}
 return{observe,transition,state,attend,open,nextNavigation,settleNavigation,navigationStatus};
}

export function installHarnessTasks(ctx,{locale='en'}={}){
 const profile=realpathSync(ctx.profileContext.dir),file=join(profile,'codex-pet-task-register.json');if(lstatSync(ctx.profileContext.dir).isSymbolicLink())fail('native-task-profile');let saved=[];
 if(existsSync(file)){const stat=lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>1024*1024)fail('native-task-storage');const value=JSON.parse(readFileSync(file,'utf8'));if(value.schemaVersion!==1)fail('native-task-storage');saved=value.items;}
 const store=createNativeTaskStore({saved,locale,persist:items=>{const temp=file+'.tmp-'+randomUUID();try{if(existsSync(file)&&lstatSync(file).isSymbolicLink())fail('native-task-storage');writeFileSync(temp,JSON.stringify({schemaVersion:1,items})+'\n',{flag:'wx',mode:0o600});renameSync(temp,file);}finally{if(existsSync(temp))unlinkSync(temp);}}});
 // provide 与 on 由同一 Cordis Fiber 持有，卸载时自动撤销，无需虚构 dispose 事件。
 ctx.provide('codexPetHarnessTasks',store);ctx.on('session/event',(session,event)=>store.observe(session,event));return store;
}

const MARK='/* codex-pet-native-tasks-v1 */',END='/* /codex-pet-native-tasks-v1 */';
const COMPLETION_MARK_049='/* codex-pet-completion-settle-049 */',COMPLETION_END_049='/* /codex-pet-completion-settle-049 */';
const WATCH_049='function registerSessionWatch(deps) {',WATCH_SHA_049='dbc4afe3c82fbd77cd89dd970d28714fe3bd0998d58fb4c161dc5adf5764b579';
const TASK_DECLARATION=MARK+'\nconst codexPetNativeTasks = deps.ctx.get?.("codexPetHarnessTasks");\n'+END+'\n';
const BLOCKING_ACTIVITY_049=`function hasBlockingActivity(activity) {
\tif (!Array.isArray(activity)) return false;
\tfor (const item of activity) {
\t\tconst kind = item?.kind;
\t\tif (kind === "job" || kind === "subagent" || kind === "schedule") return true;
\t}
\treturn false;
}`;
const BLOCKING_ACTIVITY_FIXED_049=BLOCKING_ACTIVITY_049.replace(' || kind === "schedule"','');

// 750ce23f：原生 schedule 条目是长期绑定，不代表本轮在跑；只读已有的会话活动接口。
function codexPetHasRunningWork049(ctx,sessionId){
 const waterfall=ctx.waterfall;
 if(typeof waterfall!=='function')return Promise.resolve(false);
 return Promise.resolve().then(()=>waterfall.call(ctx,'workspace/session-activity',{sessionId},()=>Promise.resolve([]))).then(hasBlockingActivity,()=>false);
}

// 83e2caea：等待后才确认完成；票据按对象身份核对，forget 后重建同会话也不会复用旧代际。
function codexPetCreateCompletionSettle049(deps){
 const records=new Map(),delay=deps.delayMs??1500;let disposed=false;
 const invalidate=sessionId=>{const record=records.get(sessionId);if(!record)return;records.delete(sessionId);if(record.timer!==null)clearTimeout(record.timer);};
 const schedule=(sessionId,commit)=>{
  if(disposed)return;
  invalidate(sessionId);
  const record={timer:null};records.set(sessionId,record);
  record.timer=setTimeout(()=>{
   record.timer=null;
   void(async()=>{
    let busy=false;try{busy=await deps.hasRunningWork(sessionId);}catch{/* 活动接口不可用时沿用原通知的放行策略。 */}
    if(disposed||records.get(sessionId)!==record)return;
    records.delete(sessionId);
    if(!busy)commit();
   })();
  },delay);
 };
 const dispose=()=>{disposed=true;for(const record of records.values())if(record.timer!==null)clearTimeout(record.timer);records.clear();};
 return{schedule,invalidate,forget:invalidate,dispose};
}

function completionBlock049(){return (COMPLETION_MARK_049+'\n'+codexPetHasRunningWork049.toString()+'\n'+codexPetCreateCompletionSettle049.toString()+'\n'+COMPLETION_END_049+'\n').replaceAll('\r\n','\n');}
const WATCH_CONTEXT_049='\tconst { ctx, cancelTerminalCleanup, lastTodoText, lastReplyText, notifyActivityTimers, publishWorkStatus, pushNotifyFrame, scheduleCompletionNotify, scheduleTerminalCleanup, terminalTimers, toolsInFlight, turnFlags, workStatus } = deps;';
const CLEAR_SESSION_049=`\t\t\t\t\tturnFlags.delete(sessionId);
\t\t\t\t\tcancelTerminalCleanup(sessionId);
\t\t\t\t\tlastTodoText.delete(sessionId);
\t\t\t\t\ttoolsInFlight.delete(sessionId);
\t\t\t\t\tworkStatus.clear(sessionId);
\t\t\t\t\tpublishWorkStatus();`;
const COMPLETION_WATCH_EDITS_049=[
 [WATCH_049,WATCH_049+'\n'+TASK_DECLARATION],
 [WATCH_CONTEXT_049,WATCH_CONTEXT_049+`
\tconst codexPetCompletion049=codexPetCreateCompletionSettle049({hasRunningWork:sessionId=>(toolsInFlight.get(sessionId)?.size??0)>0?Promise.resolve(true):codexPetHasRunningWork049(ctx,sessionId)});
\tconst codexPetClearFinishedSession049=sessionId=>{
\t\tturnFlags.delete(sessionId);codexPetCompletion049.forget(sessionId);cancelTerminalCleanup(sessionId);
\t\tlastTodoText.delete(sessionId);toolsInFlight.delete(sessionId);workStatus.clear(sessionId);publishWorkStatus();
\t};`],
 ['\t\t\tconst sessionId = String(session?.header?.id ?? session?.id ?? "unknown");','\t\t\tconst sessionId = String(session?.header?.id ?? session?.id ?? "unknown");\n\t\t\tcodexPetCompletion049.invalidate(sessionId);'],
 [CLEAR_SESSION_049,'\t\t\t\t\tcodexPetNativeTasks?.transition(session,event,null);\n\t\t\t\t\tcodexPetClearFinishedSession049(sessionId);'],
 ['if (outcome?.keepWorking) next = "working";',`if (outcome?.keepWorking) next = "working";
\t\t\tif(type==="turn/end"&&next==="success"){
\t\t\t\tif((toolsInFlight.get(sessionId)?.size??0)>0)return;
\t\t\t\tif(!shouldNotifySession(session)){
\t\t\t\t\t// 子任务完成只记录自己的真实结果，清掉动画槽，不当作父任务庆祝。
\t\t\t\t\tcodexPetNativeTasks?.transition(session,event,next);codexPetClearFinishedSession049(sessionId);return;
\t\t\t\t}
\t\t\t\tcodexPetCompletion049.schedule(sessionId,()=>{
\t\t\t\t\tif(!workStatus.setState(sessionId,"success",seq))return;
\t\t\t\t\tcodexPetNativeTasks?.transition(session,event,"success");
\t\t\t\t\tpublishWorkStatus();scheduleTerminalCleanup(sessionId);
\t\t\t\t});return;
\t\t\t}
\t\t\tcodexPetNativeTasks?.transition(session,event,next);`],
 ['\t\treturn () => {\n\t\t\tdispose();\n\t\t\tfor (const t of terminalTimers.values()) clearTimeout(t);','\t\treturn () => {\n\t\t\tdispose();\n\t\t\tcodexPetCompletion049.dispose();\n\t\t\tfor (const t of terminalTimers.values()) clearTimeout(t);'],
 ['\t\t\t\tif (isCompletionTurnEnd(event)) {\n\t\t\t\t\tscheduleCompletionNotify(sessionIdOf(session), event);','\t\t\t\tif (isCompletionTurnEnd(event)) {\n\t\t\t\t\tif((toolsInFlight.get(sessionIdOf(session))?.size??0)>0)return;\n\t\t\t\t\tscheduleCompletionNotify(sessionIdOf(session), event);'],
];
const LEGACY_WATCH_EDITS_049=[
 [WATCH_049,WATCH_049+'\n'+TASK_DECLARATION],
 ['if (outcome?.keepWorking) next = "working";','if (outcome?.keepWorking) next = "working";\n\t\t\tcodexPetNativeTasks?.transition(session,event,next);'],
 ['if (!next) {\n\t\t\t\tif (type === "turn/end") {','if (!next) {\n\t\t\t\tif (type === "turn/end") {\n\t\t\t\t\tcodexPetNativeTasks?.transition(session,event,null);'],
];

function patchCompletionHost049(source){
 const fail=()=>{throw Error('harness-completion-settle-049-anchor-mismatch');},count=(text,value)=>text.split(value).length-1;
 if(count(source,WATCH_049)!==1||count(source,'function hasBlockingActivity(activity) {')!==1)fail();
 const start=source.indexOf(WATCH_049),end=source.indexOf('\n}',start);if(end<0)fail();
 const watcher=source.slice(start,end+2),block=completionBlock049();
 const hasBlock=count(source,COMPLETION_MARK_049),hasEnd=count(source,COMPLETION_END_049);
 if(hasBlock!==hasEnd||hasBlock>1)fail();
 const fixed=hasBlock===1;
 if(fixed&&count(source,block)!==1)fail();
 if(!fixed&&(source.includes('codexPetCompletion049')||source.includes('codexPetHasRunningWork049')||source.includes('codexPetCreateCompletionSettle049')))fail();
 const beforeActivity=count(source,BLOCKING_ACTIVITY_049),afterActivity=count(source,BLOCKING_ACTIVITY_FIXED_049);
 if(beforeActivity+afterActivity!==1||fixed!==(afterActivity===1))fail();
 let native=watcher;
 const edits=fixed?COMPLETION_WATCH_EDITS_049:LEGACY_WATCH_EDITS_049,modes=new Set();
 for(const[before,after]of [...edits].reverse()){
  const afterCount=count(native,after),beforeCount=count(native.replaceAll(after,''),before);
  if(afterCount+beforeCount!==1)fail();modes.add(afterCount===1);
  if(afterCount===1)native=native.replace(after,()=>before);
 }
 if(modes.size!==1||fixed&&!modes.has(true)||createHash('sha256').update(native).digest('hex')!==WATCH_SHA_049)fail();
 if(fixed)return source;
 let replacement=native;
 for(const[before,after]of COMPLETION_WATCH_EDITS_049){if(count(replacement,before)!==1)fail();replacement=replacement.replace(before,()=>after);}
 return source.replace(watcher,()=>block+replacement).replace(BLOCKING_ACTIVITY_049,()=>BLOCKING_ACTIVITY_FIXED_049);
}

export function patchNativeTaskHost(input,{version}={}){
 let source=input.replaceAll('\r\n','\n');const anchor=WATCH_049,block=TASK_DECLARATION;
 if(version==='0.4.9'||version===undefined&&source.includes('codex-pet-completion-settle-049'))source=patchCompletionHost049(source);
 else{
 if(source.includes('codex-pet-completion-settle-049'))fail('harness-completion-settle-049-anchor-mismatch');
 if(!source.includes(MARK)){if(source.split(anchor).length!==2)fail('harness-native-tasks-anchor');source=source.replace(anchor,anchor+'\n'+block);}else if(source.split(block).length!==2)fail('harness-native-tasks-anchor');
 // 上游会在并行工具尚未结束时把终态改回 working，必须等它决策后再投影。
 if(source.split('let next = reduceWorkStatus(event, turnFlags.get(sessionId));').length!==2)fail('harness-native-tasks-anchor');
 const reduce='if (outcome?.keepWorking) next = "working";',reduced=reduce+'\n\t\t\tcodexPetNativeTasks?.transition(session,event,next);';if(source.includes(reduced)){}else if(source.split(reduce).length===2)source=source.replace(reduce,reduced);else fail('harness-native-tasks-anchor');
 const empty='if (!next) {\n\t\t\t\tif (type === "turn/end") {',emptyPatched='if (!next) {\n\t\t\t\tif (type === "turn/end") {\n\t\t\t\t\tcodexPetNativeTasks?.transition(session,event,null);';if(source.includes(emptyPatched)){}else if(source.split(empty).length===2)source=source.replace(empty,emptyPatched);else fail('harness-native-tasks-anchor');
 }
 const route='function createPetRouter(deps) {\n\treturn async (url, rest, method, body, signal) => {';
 const routes=`\t\t/* codex-pet-native-tasks-routes-v1 */
\t\tif(rest === "native-tasks" || rest.startsWith("native-tasks/")) {
\t\t if(!codexPetNativeTasks)return{kind:"json",status:503,obj:{error:"native-tasks-unavailable"}};
\t\t try{let obj;if(rest==="native-tasks"&&method==="GET")obj=codexPetNativeTasks.state();else if(rest==="native-tasks/navigation"&&method==="GET")obj={item:codexPetNativeTasks.nextNavigation()};else if(rest==="native-tasks/navigation-status"&&method==="GET")obj=codexPetNativeTasks.navigationStatus(url.searchParams.get("ticket"));else if(method==="POST"){const value=JSON.parse(body||"null");if(!value||typeof value!=="object"||Array.isArray(value))throw Error();if(rest==="native-tasks/attend"&&Object.keys(value).every(k=>["id","action","until"].includes(k)))obj=codexPetNativeTasks.attend(value);else if(rest==="native-tasks/open"&&Object.keys(value).length===1&&typeof value.id==="string")obj=codexPetNativeTasks.open(value.id);else if(rest==="native-tasks/navigation-settle"&&Object.keys(value).length===2&&typeof value.ticket==="string"&&typeof value.ok==="boolean")obj={accepted:codexPetNativeTasks.settleNavigation(value)};else throw Error();}else return{kind:"json",status:405,obj:{error:"method-not-allowed"}};return{kind:"json",status:200,obj,headers:{"cache-control":"no-store"}};}catch{return{kind:"json",status:400,obj:{error:"native-task-action"}};}
\t\t}
\t\t/* /codex-pet-native-tasks-routes-v1 */
`;
 const routerStart=route+'\n\t\tconst codexPetNativeTasks = deps.ctx.get?.("codexPetHarnessTasks");\n';
 if(source.includes('/* codex-pet-native-tasks-routes-v1 */')){if(!source.includes(routerStart+routes))fail('harness-native-tasks-anchor');}else{if(source.split(route).length!==2)fail('harness-native-tasks-anchor');source=source.replace(route,routerStart+routes);}return source;
}

export function prepareHarnessTasks({profileDir}){
 if(!isAbsolute(profileDir||'')||lstatSync(profileDir).isSymbolicLink())fail('native-task-profile');const profile=realpathSync(profileDir),require=createRequire(join(profile,'package.json')),pkg=realpathSync(dirname(require.resolve('dsh-pet/package.json')));if(!inside(profile,pkg))fail('native-task-outside-profile');const meta=JSON.parse(readFileSync(join(pkg,'package.json'),'utf8'));if(meta.name!=='dsh-pet'||!['0.4.0','0.4.1','0.4.3','0.4.5','0.4.6','0.4.7','0.4.8','0.4.9'].includes(meta.version))fail('harness-dsh-pet-0.4.0-or-0.4.1-or-0.4.3-or-0.4.5-or-0.4.6-or-0.4.7-or-0.4.8-or-0.4.9-required');const file=join(pkg,'lib/index.js'),stat=lstatSync(file),real=realpathSync(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>8*1024*1024||!inside(profile,real)||!inside(pkg,real))fail('native-task-file');const before=readFileSync(file,'utf8'),after=patchNativeTaskHost(before,{version:meta.version});if(before===after)return{status:'current',files:[]};if(readFileSync(file,'utf8')!==before||realpathSync(file)!==real)fail('harness-upstream-file-changed');const tmp=join(dirname(file),basename(file)+'.tasks-'+randomUUID());try{writeFileSync(tmp,after,{flag:'wx',mode:stat.mode});renameSync(tmp,file);}finally{if(existsSync(tmp))unlinkSync(tmp);}return{status:'updated',files:['lib/index.js']};
}
