import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import vm from 'node:vm';
import {
 patchHarnessRevealHost049,patchHarnessRevealClient049,
 normalizeHarnessRevealHost049,normalizeHarnessRevealClient049,
 inspectHarnessReveal049,patchHarnessReveal049,normalizeHarnessReveal049,
} from '../harness/reveal-fix-049.mjs';
import {readUpstream} from './support/harness-upstream.mjs';

const native={host:readUpstream('lib/index.js'),client:readUpstream('lib/client.js')};
const lf=source=>source.replaceAll('\r\n','\n');
const plain=value=>JSON.parse(JSON.stringify(value));
const MARK='/* codex-pet-harness-reveal-049 */',END='/* /codex-pet-harness-reveal-049 */';
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function scope(source,start){
 const from=source.indexOf(start),closing=source.indexOf('\n}',from);
 assert.ok(from>=0&&closing>from,'使用实际产物中的完整函数');
 return source.slice(from,closing+2);
}
function header(source){
 const from=source.indexOf(MARK),to=source.indexOf(END,from);
 assert.ok(from>=0&&to>from,'读取实际生成的辅助函数块');
 return source.slice(from,to+END.length);
}
// 从官方049原件读取含前导斜杠的常量，避免夹具掩盖双斜杠路由错误。
const segment=JSON.parse(/^const ROUTE_SEGMENT = ("[^"]+");$/m.exec(native.host)[1]);
const target=segment+'/reveal';

function timerQueue(){
 const timers=new Map();
 return{timers,setTimeout(fn,delay){const id={unref(){}};timers.set(id,{fn,delay});return id;},clearTimeout(id){timers.delete(id);}};
}

/** 运行真实已补的HTTP闭包；认证、普通业务和进程全部使用合成对象。 */
function hostFixture({connection,auth=()=>undefined,platform='win32',desktop=true,env={},outcome='spawn'}={}){
 const source=patchHarnessReveal049(native).host,clock=timerQueue();
 const calls={spawn:[],children:[],body:0,dispatch:[],auth:0,unref:0,kill:0};let registered;
 const environment={SystemRoot:'C:\\Windows',ELECTRON_RUN_AS_NODE:'1',KEEP:'retained',...env};
 const ctx={connection:connection===undefined?{requestRejection(req){calls.auth++;assert.equal(this,ctx.connection);assert.ok(req.headers);return auth(req);}}:connection,
  effect:fn=>fn(),webServer:{register(route){registered=route;return()=>{};}},logger:{warn(){}}};
 const sendJson=(res,status,body,headers)=>{res.status=status;res.body=plain(body);res.headers=plain(headers||{});res.writableEnded=true;};
 const context=vm.createContext({ROUTE_SEGMENT:segment,URL,AbortController,Promise,
  process:{platform,versions:desktop?{electron:'44.7.0'}:{},env:environment},
  setTimeout:clock.setTimeout,clearTimeout:clock.clearTimeout,
  spawn(command,args,options){
   calls.spawn.push({command,args:plain(args),options:plain(options)});
   if(outcome==='throw')throw Error('synthetic spawn failure');
   const child=new EventEmitter();child.pid=4321;child.unref=()=>{calls.unref++;};child.kill=()=>{calls.kill++;};calls.children.push(child);
   if(outcome!=='pending')queueMicrotask(()=>{child.emit(outcome==='error'?'error':outcome==='close'?'close':'spawn',outcome==='error'?Error('synthetic spawn error'):0);queueMicrotask(()=>child.emit('close',0));});
   return child;
  },
  readBody:async()=>{calls.body++;return '';},sendJson,
  sendText(){assert.fail('此夹具不应写文本响应');},sendFile(){assert.fail('此夹具不应发送文件');},
  failureBody:(code,message)=>({error:{code,message}}),
  createPetRouter:()=>async(url,rest,method,body)=>{calls.dispatch.push({url:url.pathname,rest,method,body});return{kind:'json',status:404,obj:{error:'not-found'}};},
 });
 vm.runInContext(header(source)+'\n'+scope(source,'function createHttpRoute(deps) {')+'\n'+scope(source,'function registerHttpRoute(ctx, handlePetRoute) {')+'\nglobalThis.fixture={createHttpRoute,registerHttpRoute};',context);
 const {handlePetRoute}=context.fixture.createHttpRoute({});context.fixture.registerHttpRoute(ctx,handlePetRoute);
 async function invoke({url=target,method='POST',headers={}}={}){
  const req={url,method,headers},res=new EventEmitter();res.destroyed=false;res.writableEnded=false;
  res.writeHead=(status,values)=>{res.status=status;res.headers=values;return res;};
  res.end=value=>{res.body=value?JSON.parse(value):undefined;res.writableEnded=true;};
  await registered.handler(req,res);assert.equal(res.listenerCount('close'),0);return res;
 }
 return{invoke,calls,ctx,environment,...clock};
}

/** 不创建窗口，只运行真实jumpToSession与生成的两段浏览器辅助函数。 */
function clientFixture({electron=true,response={status:200,body:{revealed:true}},reject=false,throwSession=false}={}){
 const source=patchHarnessReveal049(native).client,clock=timerQueue(),order=[],requests=[],frames=[],sessions=[];
 const context=vm.createContext({ROUTE_PATH:'/synthetic-mount'+segment,
  sessionNavigator:{openSession(id){order.push('session');sessions.push(id);if(throwSession)throw Error('synthetic missing session');}},
  window:{focus(){order.push('focus');}},navigator:{userAgent:electron?'Synthetic Electron/44':'Synthetic Browser'},
  document:{createElement(name){assert.equal(name,'iframe');const frame={style:{},removed:false,remove(){this.removed=true;}};frames.push(frame);return frame;},body:{append(frame){order.push('frame');assert.equal(frame,frames.at(-1));}}},
  AbortSignal:{timeout:delay=>({syntheticTimeout:delay})},
  fetch(url,options){order.push('fetch');requests.push({url,options});return reject?Promise.reject(Error('synthetic network failure')):Promise.resolve({status:response.status,json:()=>response.badJson?Promise.reject(Error('synthetic invalid JSON')):Promise.resolve(response.body)});},
  setTimeout:clock.setTimeout,clearTimeout:clock.clearTimeout,
 });
 vm.runInContext(header(source)+'\n'+scope(source,'function jumpToSession(sessionId) {')+'\nglobalThis.fixture={jumpToSession};',context);
 return{jump:id=>context.fixture.jumpToSession(id),order,requests,frames,sessions,...clock};
}

test('真实049双文件补丁可往返、重复应用，CRLF归一后仍为完整同一组',()=>{
 const patched=patchHarnessReveal049(native);
 assert.deepEqual(inspectHarnessReveal049(native),{state:'native'});
 assert.deepEqual(inspectHarnessReveal049(patched),{state:'patched'});
 assert.deepEqual(patchHarnessReveal049(patched),patched);
 assert.deepEqual(normalizeHarnessReveal049(patched),{host:lf(native.host),client:lf(native.client)});
 assert.equal(patchHarnessRevealHost049(native.host),patched.host);assert.equal(patchHarnessRevealClient049(native.client),patched.client);
 assert.equal(normalizeHarnessRevealHost049(patched.host),lf(native.host));assert.equal(normalizeHarnessRevealClient049(patched.client),lf(native.client));
 const crlf=Object.fromEntries(Object.entries(patched).map(([key,value])=>[key,value.replaceAll('\n','\r\n')]));
 assert.deepEqual(patchHarnessReveal049(crlf),patched);assert.deepEqual(normalizeHarnessReveal049(crlf),{host:lf(native.host),client:lf(native.client)});
});

test('跨文件半组、丢失或重复header、完整函数未知改写均拒绝，既有其它代码不改写',()=>{
 const patched=patchHarnessReveal049(native);
 for(const pair of [{host:patched.host,client:native.client},{host:native.host,client:patched.client}])for(const fn of [inspectHarnessReveal049,patchHarnessReveal049,normalizeHarnessReveal049])assert.throws(()=>fn(pair),/anchor-mismatch/);
 const brokenHost=[patched.host.replace(header(patched.host),''),patched.host.replace(scope(patched.host,'function registerHttpRoute('),scope(lf(native.host),'function registerHttpRoute(')),patched.host+header(patched.host),patched.host.replace("['dsh://open']","['dsh://wrong']"),lf(native.host).replace('const readsBody =','const changedReadsBody =')];
 for(const host of brokenHost)assert.throws(()=>patchHarnessRevealHost049(host),/anchor-mismatch/);
 const brokenClient=[patched.client.replace(header(patched.client),''),patched.client.replace(scope(patched.client,'function jumpToSession('),scope(lf(native.client),'function jumpToSession(')),patched.client+header(patched.client),lf(native.client).replace('window.focus();','window.blur();')];
 for(const client of brokenClient)assert.throws(()=>patchHarnessRevealClient049(client),/anchor-mismatch/);
 const decorated={host:'/* existing native host fixes */\n'+native.host,client:'/* existing native client fixes */\n'+native.client};
 assert.deepEqual(normalizeHarnessReveal049(patchHarnessReveal049(decorated)),{host:lf(decorated.host),client:lf(decorated.client)});
});

test('真实HTTP入口只接受同步undefined认证，保留this，正常单斜杠路径无需body或业务router',async()=>{
 const f=hostFixture(),res=await f.invoke();await turn();
 assert.equal(res.status,200);assert.deepEqual(res.body,{revealed:true});assert.equal(res.headers['cache-control'],'no-store');
 assert.equal(f.calls.auth,1);assert.equal(f.calls.body,0);assert.equal(f.calls.dispatch.length,0);assert.equal(f.calls.spawn.length,1);
 assert.equal(f.calls.spawn[0].command,'C:\\Windows\\explorer.exe');assert.deepEqual(f.calls.spawn[0].args,['dsh://open']);
 const options=f.calls.spawn[0].options;assert.equal(options.detached,true);assert.equal(options.windowsHide,true);assert.equal(options.stdio,'ignore');
 assert.equal(options.env.KEEP,'retained');assert.equal(Object.hasOwn(options.env,'ELECTRON_RUN_AS_NODE'),false);assert.equal(f.environment.ELECTRON_RUN_AS_NODE,'1');assert.equal(f.calls.unref,1);assert.equal(f.timers.size,0);
});

test('认证缺失、异常、401/403、伪成功返回及Promise全部拒绝且不拉起进程',async()=>{
 const cases=[{connection:null},{connection:{}},{auth:()=>{throw Error('synthetic auth failure');}},...[
  [401,401],[403,403],[null,403],[false,403],[true,403],[0,403],['',403],['undefined',403],
 ].map(([value,status])=>({auth:()=>value,status})),{auth:()=>Promise.resolve(undefined)},{auth:()=>Promise.reject(Error('synthetic rejected auth'))}];
 for(const entry of cases){const f=hostFixture(entry),res=await f.invoke();assert.equal(res.status,entry.status||403);assert.deepEqual(res.body,{revealed:false});assert.equal(f.calls.spawn.length,0);assert.equal(f.calls.body,0);assert.equal(f.calls.dispatch.length,0);}
 await turn();
});

test('reveal只收无体POST；非标准路径继续原路由，编码和查询不能绕到进程能力',async()=>{
 const get=hostFixture(),res=await get.invoke({method:'GET'});assert.equal(res.status,405);assert.equal(get.calls.auth,0);assert.equal(get.calls.spawn.length,0);
 for(const headers of [{'content-length':'1'},{'content-length':'invalid'},{'content-length':['0']},{'transfer-encoding':'chunked'}]){const f=hostFixture(),result=await f.invoke({headers});assert.equal(result.status,400);assert.equal(f.calls.spawn.length,0);assert.equal(f.calls.body,0);}
 const empty=hostFixture();assert.equal((await empty.invoke({headers:{'content-length':'0'}})).body.revealed,true);
 for(const url of [segment+'/%72eveal',target+'?x=1',target+'/',target+'ed','/'+target,segment+'/state']){
  const f=hostFixture(),result=await f.invoke({url});assert.equal(result.status,404);assert.equal(f.calls.auth,0);assert.equal(f.calls.spawn.length,0);assert.equal(f.calls.dispatch.length,1);
 }
});

test('宿主形态、Windows绝对explorer与跨平台opener只影响固定协议，不接收调用者命令',async()=>{
 const web=hostFixture({desktop:false});assert.deepEqual((await web.invoke()).body,{revealed:false});assert.equal(web.calls.spawn.length,0);
 for(const root of ['relative','C:relative','C:\\Windows\nunsafe']){const f=hostFixture({env:{SystemRoot:root}});assert.deepEqual((await f.invoke()).body,{revealed:false});assert.equal(f.calls.spawn.length,0);}
 const windir=hostFixture({env:{SystemRoot:'',WINDIR:'D:\\Windows\\'}});assert.equal((await windir.invoke()).body.revealed,true);assert.equal(windir.calls.spawn[0].command,'D:\\Windows\\explorer.exe');
 const fallback=hostFixture({env:{SystemRoot:'',WINDIR:''}});assert.equal((await fallback.invoke()).body.revealed,true);assert.equal(fallback.calls.spawn[0].command,'C:\\Windows\\explorer.exe');
 for(const [platform,command]of [['darwin','open'],['linux','xdg-open']]){const f=hostFixture({platform});assert.equal((await f.invoke()).body.revealed,true);assert.equal(f.calls.spawn[0].command,command);assert.deepEqual(f.calls.spawn[0].args,['dsh://open']);}
 const mixed=hostFixture({env:{electron_run_as_node:'1'}});await mixed.invoke();assert.equal(Object.keys(mixed.calls.spawn[0].options.env).some(key=>key.toUpperCase()==='ELECTRON_RUN_AS_NODE'),false);
});

test('opener同步错误、异步错误与提前close归一失败，清timer和自有事件监听',async()=>{
 for(const outcome of ['throw','error','close']){
  const f=hostFixture({outcome}),res=await f.invoke();await turn();assert.equal(res.status,200);assert.deepEqual(res.body,{revealed:false});assert.equal(f.timers.size,0);
  for(const child of f.calls.children){assert.equal(child.listenerCount('spawn'),0);assert.equal(child.listenerCount('error'),0);assert.equal(child.listenerCount('close'),0);}
 }
});

test('opener迟迟不启动时有界结束且只清理本次合成child，成功后可容纳迟到error',async()=>{
 const waiting=hostFixture({outcome:'pending'}),pending=waiting.invoke();await Promise.resolve();
 assert.equal(waiting.timers.size,1);const watchdog=[...waiting.timers.values()][0];assert.equal(watchdog.delay,3000);watchdog.fn();
 const result=await pending;assert.deepEqual(result.body,{revealed:false});assert.equal(waiting.calls.kill,1);assert.equal(waiting.calls.unref,1);assert.equal(waiting.timers.size,0);
 waiting.calls.children[0].emit('close',0);assert.equal(waiting.calls.children[0].listenerCount('error'),0);
 const success=hostFixture({outcome:'pending'}),finished=success.invoke();await Promise.resolve();const child=success.calls.children[0];child.emit('spawn');
 assert.deepEqual((await finished).body,{revealed:true});assert.equal(success.timers.size,0);assert.doesNotThrow(()=>child.emit('error',Error('synthetic late opener error')));assert.equal(child.listenerCount('spawn'),0);assert.equal(child.listenerCount('error'),0);
});

test('client先切真实会话再focus，仅Electron向当前挂载前缀发无体POST，成功不重复深链',async()=>{
 const f=clientFixture();f.jump('synthetic-native-session');await turn();
 assert.deepEqual(f.order,['session','focus','fetch']);assert.deepEqual(f.sessions,['synthetic-native-session']);assert.equal(f.frames.length,0);
 assert.equal(f.requests[0].url,'/synthetic-mount'+target);assert.equal(f.requests[0].options.method,'POST');assert.equal(f.requests[0].options.credentials,'same-origin');assert.equal(Object.hasOwn(f.requests[0].options,'body'),false);assert.equal(JSON.stringify(f.requests[0].options).includes('synthetic-native-session'),false);
 const noSession=clientFixture();noSession.jump(undefined);await turn();assert.deepEqual(noSession.order,['focus','fetch']);assert.equal(noSession.sessions.length,0);
 const deleted=clientFixture({throwSession:true});deleted.jump('synthetic-deleted-session');await turn();assert.deepEqual(deleted.order,['session','focus','fetch']);
});

test('client非2xx、revealed非true、无效JSON和网络失败均回落固定iframe并按时移除',async()=>{
 const cases=[{response:{status:403,body:{revealed:true}}},{response:{status:500,body:{revealed:true}}},{response:{status:200,body:{revealed:false}}},{response:{status:200,body:{revealed:'true'}}},{response:{status:200,body:null}},{response:{status:200,badJson:true}},{reject:true}];
 for(const entry of cases){const f=clientFixture(entry);f.jump('synthetic-native-session');await turn();assert.deepEqual(f.order,['session','focus','fetch','frame']);assert.equal(f.frames.length,1);assert.equal(f.frames[0].src,'dsh://open');assert.equal(f.frames[0].style.display,'none');const timer=[...f.timers.values()][0];assert.equal(timer.delay,1000);timer.fn();assert.equal(f.frames[0].removed,true);}
});

test('普通浏览器或remote页面只定位会话并focus，不POST本机reveal也不发系统深链',async()=>{
 const f=clientFixture({electron:false});f.jump('synthetic-browser-session');await turn();assert.deepEqual(f.order,['session','focus']);assert.equal(f.requests.length,0);assert.equal(f.frames.length,0);assert.equal(f.timers.size,0);
});
