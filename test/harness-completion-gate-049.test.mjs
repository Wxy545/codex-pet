import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, linkSync, lstatSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {tmpdir} from 'node:os';
import {readUpstream, upstreamVersion} from './support/harness-upstream.mjs';
import {UPSTREAM_SHA256_049} from '../scripts/upstream-snapshot-049.mjs';
import {prepareHarnessDependency} from '../harness/motion-fix.mjs';
import {prepareHarnessBalance} from '../harness/native-balance.mjs';
import {patchHarnessRemoteState, prepareHarnessRemoteState} from '../harness/native-remote-state.mjs';
import {createNativeTaskStore, patchNativeTaskHost, prepareHarnessTasks} from '../harness/native-tasks.mjs';

const original = readUpstream('lib/index.js');
const only049 = {skip: upstreamVersion !== '0.4.9'};
const gateMark = '/* codex-pet-completion-settle-049 */';
const gateEnd = '/* /codex-pet-completion-settle-049 */';
const remoteMark = '/* codex-pet-native-remote-state-v1 */';
const remoteEnd = '/* /codex-pet-native-remote-state-v1 */';
const event = (type, seq, data = {}) => ({type, seq, data});
const session = (id = 'synthetic-completion-session', header = {}) => ({
  header: {id, cwd: 'C:/synthetic/completion-project', ...header},
});
const completed = (seq, turn = 1) => event('turn/end', seq, {turn, reason: {kind: 'completed'}});

function replaceExactly(source, before, after) {
  assert.equal(source.split(before).length, 2, '夹具替换必须唯一命中');
  return source.replace(before, () => after);
}

function actualFunction(source, name) {
  const anchor = 'function ' + name + '(';
  let start = source.indexOf(anchor);
  assert.ok(start >= 0, '真实函数必须存在：' + name);
  assert.equal(source.indexOf(anchor, start + anchor.length), -1, '真实函数必须唯一：' + name);
  if (source.slice(start - 6, start) === 'async ') start -= 6;
  const end = source.indexOf('\n}', start) + 2;
  assert.ok(end > start, '真实函数必须完整：' + name);
  return source.slice(start, end);
}

function markedBlock(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker), stop = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && stop > start, '完整标记块必须存在');
  assert.equal(source.indexOf(startMarker, start + startMarker.length), -1);
  assert.equal(source.indexOf(endMarker, stop + endMarker.length), -1);
  return source.slice(start, stop + endMarker.length);
}

function patchedHost() {
  return patchNativeTaskHost(patchHarnessRemoteState(original, {version: '0.4.9'}), {version: '0.4.9'});
}

function clockFixture() {
  let now = 1_000_000, serial = 0;
  const pending = new Map(), history = new Map();
  return {
    now: () => now,
    pending,
    history,
    setTimeout(fn, delay) {
      assert.equal(typeof fn, 'function');
      assert.ok(Number.isFinite(delay) && delay >= 0);
      const id = ++serial, entry = {fn, at: now + delay};
      pending.set(id, entry);
      history.set(id, entry);
      return id;
    },
    clearTimeout(id) {pending.delete(id);},
    advance(ms) {
      const target = now + ms;
      for (;;) {
        const next = [...pending.entries()].filter(([, item]) => item.at <= target)
          .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!next) break;
        const [id, entry] = next;
        now = entry.at;
        pending.delete(id);
        entry.fn();
      }
      now = target;
    },
  };
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => {resolve = yes; reject = no;});
  return {promise, resolve, reject};
}

// 只推进微任务；所有 1.5s/5s/30s 都由夹具时钟驱动，不依赖墙钟等待。
async function settleAsync() {
  for (let i = 0; i < 16; i++) await Promise.resolve();
}

function serviceFixture({source = patchedHost(), activity = () => [], waterfall = true} = {}) {
  const clock = clockFixture(), services = {}, disposers = [], published = [], frames = [], calls = [];
  const handlers = new Map(), persisted = [], transitions = [];
  const tasks = createNativeTaskStore({now: clock.now, persist: rows => persisted.push(structuredClone(rows))});
  services.codexPetHarnessTasks = {
    ...tasks,
    transition(s, e, next) {
      transitions.push({sessionId: s.header.id, seq: e.seq, next});
      return tasks.transition(s, e, next);
    },
  };
  const ctx = {
    provide(name, service) {services[name] = service;},
    get(name) {return services[name];},
    effect(setup) {const dispose = setup(); if (typeof dispose === 'function') disposers.push(dispose);},
    on(name, listener) {
      const list = handlers.get(name) ?? new Set();
      handlers.set(name, list);
      list.add(listener);
      return () => list.delete(listener);
    },
  };
  if (waterfall) ctx.waterfall = function (name, request, next) {
    assert.equal(this, ctx, '真实 waterfall 必须保留 ctx 接收者');
    calls.push({name, sessionId: request.sessionId});
    assert.equal(name, 'workspace/session-activity');
    assert.equal(typeof next, 'function');
    return activity(request.sessionId, calls.length);
  };
  const workStart = source.indexOf('function turnEndState(kind) {');
  const workStop = source.indexOf('//#endregion', source.indexOf('var WorkStatusStore = class'));
  const notifyStart = source.indexOf('function shouldNotifySession(session) {');
  const notifyStop = source.indexOf('//#endregion', notifyStart);
  assert.ok(workStart >= 0 && workStop > workStart && notifyStart >= 0 && notifyStop > notifyStart);
  const context = {
    Date: class extends Date {static now() {return clock.now();}},
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    ctx,
    published,
    state: {writeSection(name, frame) {assert.equal(name, 'notify'); frames.push(structuredClone(frame));}},
    // 工具随机文案与本次活动门无关；保留上游真实调用记账、reducer、watcher 和通知闭包。
    toolDetailFromEvent: e => 'Synthetic tool ' + String(e.data?.callId ?? 'unknown'),
  };
  vm.createContext(context);
  vm.runInContext([
    source.slice(workStart, workStop),
    source.slice(notifyStart, notifyStop),
    actualFunction(source, 'toolCallIdOf'),
    actualFunction(source, 'trackToolPhase'),
    actualFunction(source, 'trackToolEvent'),
    markedBlock(source, gateMark, gateEnd),
    actualFunction(source, 'createSessionNotify'),
    actualFunction(source, 'registerSessionWatch'),
    'var workStatus = new WorkStatusStore();',
    'var publishWorkStatus = () => published.push({...workStatus.snapshot()});',
    'var notify = createSessionNotify({ctx, state, workStatus, publishWorkStatus});',
    markedBlock(source, remoteMark, remoteEnd),
    'registerSessionWatch({...notify, ctx, workStatus, publishWorkStatus});',
  ].join('\n'), context);
  return {
    clock, tasks, persisted, transitions, frames, calls, published,
    store: context.workStatus,
    notify: context.notify,
    qq: services.codexPetQQState,
    snapshot: () => structuredClone({...context.workStatus.snapshot()}),
    emit(s, e) {
      // 与 installHarnessTasks 的真实注册顺序一致：先观察元数据，再由 watcher 决定展示状态。
      tasks.observe(s, e);
      for (const listener of [...handlers.get('session/event') ?? []]) listener(s, e);
    },
    dispose() {for (const dispose of disposers.splice(0).reverse()) dispose();},
  };
}

function startResult(f, s, turn = 1, firstSeq = 1) {
  f.emit(s, event('turn/start', firstSeq, {turn}));
  f.emit(s, event('tool/result', firstSeq + 1, {turn, message: {source: {callId: 'synthetic-no-pending-call'}}}));
  assert.equal(f.store.stateOf(s.header.id), 'result');
}

function helperFixture(hasRunningWork) {
  const clock = clockFixture();
  const context = {setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, hasRunningWork};
  vm.createContext(context);
  vm.runInContext(markedBlock(patchedHost(), gateMark, gateEnd) +
    '\nvar gate = codexPetCreateCompletionSettle049({hasRunningWork});', context);
  return {clock, gate: context.gate};
}

test('049主会话先等1.5秒真实活动门，提交成功时才更新持久任务，五秒后仅清动画槽', only049, async () => {
  const f = serviceFixture(), s = session();
  startResult(f, s);
  const rowId = f.tasks.state().items[0].id;
  f.emit(s, completed(3));
  assert.equal(f.store.stateOf(s.header.id), 'result');
  assert.equal(f.tasks.state().items[0].state, 'result');
  assert.equal(f.notify.terminalTimers.size, 0);
  assert.equal(f.transitions.some(row => row.next === 'success'), false);
  f.clock.advance(1499);
  await settleAsync();
  assert.equal(f.calls.length, 0);
  assert.equal(f.frames.length, 0);
  f.clock.advance(1);
  await settleAsync();
  assert.equal(f.store.stateOf(s.header.id), 'success');
  assert.equal(f.tasks.state().items[0].state, 'success');
  assert.equal(f.tasks.state().items[0].id, rowId);
  assert.equal(f.transitions.filter(row => row.next === 'success').length, 1);
  assert.equal(f.notify.terminalTimers.size, 1);
  assert.ok(f.calls.length >= 2, '状态门与原生通知均实际查询活动');
  assert.ok(f.calls.every(row => row.sessionId === s.header.id));
  assert.equal(f.frames.length, 1);
  f.clock.advance(4999);
  assert.equal(f.store.stateOf(s.header.id), 'success');
  f.clock.advance(1);
  assert.equal(f.store.has(s.header.id), false);
  assert.equal(f.tasks.state().items[0].id, rowId);
  assert.equal(f.tasks.state().items[0].state, 'success');
  assert.equal(f.persisted.at(-1)[0].state, 'success');
  f.dispose();
});

test('049只有job和subagent阻止状态与通知，不合成working或提前持久化success', only049, async () => {
  for (const kind of ['job', 'subagent']) {
    const f = serviceFixture({activity: () => [{kind}]}), s = session('synthetic-blocked-' + kind);
    startResult(f, s);
    f.emit(s, completed(3));
    f.clock.advance(1500);
    await settleAsync();
    assert.equal(f.store.stateOf(s.header.id), 'result', kind);
    assert.equal(f.tasks.state().items[0].state, 'result', kind);
    assert.equal(f.notify.terminalTimers.size, 0, kind);
    assert.equal(f.frames.length, 0, kind);
    f.clock.advance(30_000);
    await settleAsync();
    assert.equal(f.tasks.state().items[0].state, 'result', '有活后不自动补做完成');
    f.dispose();
  }
});

test('049 schedule、turn、未知族及坏形状放行，活动查询缺失或异常仍能完成', only049, async () => {
  const cases = [
    {activity: () => [{kind: 'schedule'}, {kind: 'turn'}, {kind: 'future-family'}, null, {}]},
    {activity: () => null},
    {activity: () => ({kind: 'job'})},
    {activity: () => {throw Error('synthetic activity unavailable');}},
    {activity: () => Promise.reject(Error('synthetic activity rejected'))},
    {waterfall: false},
  ];
  for (const [index, options] of cases.entries()) {
    const f = serviceFixture(options), s = session('synthetic-permitted-' + index);
    startResult(f, s);
    f.emit(s, completed(3));
    f.clock.advance(1500);
    await settleAsync();
    assert.equal(f.store.stateOf(s.header.id), 'success', String(index));
    assert.equal(f.tasks.state().items[0].state, 'success', String(index));
    assert.equal(f.frames.length, 1, '原生通知与状态使用相同活动口径');
    f.dispose();
  }
});

test('049子代理和委派会话不播放完成，持久任务仍记真实成功，普通fork不被误静音', only049, async () => {
  for (const [index, header] of [{origin: 'subagent'}, {delegationDepth: 1}].entries()) {
    const f = serviceFixture(), s = session('synthetic-child-' + index, header);
    startResult(f, s);
    f.emit(s, completed(3));
    assert.equal(f.store.has(s.header.id), false);
    assert.equal(f.tasks.state().items[0].state, 'success');
    assert.equal(f.tasks.state().items[0].active, false);
    assert.equal(f.persisted.at(-1)[0].state, 'success');
    f.clock.advance(6500);
    await settleAsync();
    assert.equal(f.store.has(s.header.id), false);
    assert.equal(f.frames.length, 0);
    assert.equal(f.calls.length, 0, '子会话不挂完成活动门');
    f.dispose();
  }
  const f = serviceFixture(), fork = session('synthetic-main-fork', {parentSession: 'synthetic-parent'});
  startResult(f, fork);
  f.emit(fork, completed(3));
  f.clock.advance(1500);
  await settleAsync();
  assert.equal(f.store.stateOf(fork.header.id), 'success');
  assert.equal(f.frames.length, 1);
  f.dispose();
});

test('049并行工具结果先保留working，最后工具归还todo后才进入完成门', only049, async () => {
  const f = serviceFixture(), s = session('synthetic-parallel-tools');
  f.emit(s, event('turn/start', 1, {turn: 1}));
  f.emit(s, event('todo/write', 2, {todos: [{status: 'in_progress', content: 'Synthetic retained todo'}]}));
  for (const [index, callId] of ['synthetic-call-a', 'synthetic-call-b'].entries()) {
    f.emit(s, event('tool/call', 3 + index, {turn: 1, callId, name: 'read', arguments: '{}'}));
  }
  f.emit(s, event('tool/result', 5, {turn: 1, message: {source: {callId: 'synthetic-call-a'}}}));
  assert.equal(f.store.stateOf(s.header.id), 'working');
  assert.equal(f.tasks.state().items[0].state, 'working');
  assert.equal(f.store.taskOf(s.header.id), 'Synthetic tool synthetic-call-b');
  assert.equal(f.calls.length, 0);
  f.emit(s, completed(6));
  f.clock.advance(1500);
  await settleAsync();
  assert.equal(f.store.stateOf(s.header.id), 'working', '仍有工具时完成事件不抢过保活保护');
  assert.equal(f.tasks.state().items[0].state, 'working');
  assert.equal(f.calls.length, 0, '仍有工具时不挂活动门');
  assert.equal(f.frames.length, 0, '同会话在途工具也阻止原生完成通知');
  f.emit(s, event('tool/result', 7, {turn: 1, message: {source: {callId: 'synthetic-call-b'}}}));
  assert.equal(f.store.stateOf(s.header.id), 'result');
  assert.equal(f.store.taskOf(s.header.id), 'Synthetic retained todo');
  f.emit(s, completed(8));
  assert.equal(f.tasks.state().items[0].state, 'result');
  f.clock.advance(1500);
  await settleAsync();
  assert.equal(f.store.stateOf(s.header.id), 'success');
  assert.equal(f.tasks.state().items[0].state, 'success');
  assert.equal(f.store.taskOf(s.header.id), 'Synthetic retained todo');
  f.dispose();
});

test('049展示store拒绝过时提交时不提前把持久任务标记成功', only049, async () => {
  const query = deferred(), f = serviceFixture({activity: () => query.promise});
  const s = session('synthetic-store-rejected-success');
  startResult(f, s);
  f.emit(s, completed(3));
  f.clock.advance(1500);
  // 模拟其它合法写入者已提交更高序号；同态旧序号由真实WorkStatusStore拒绝。
  f.store.setState(s.header.id, 'success', 100);
  query.resolve([]);
  await settleAsync();
  assert.equal(f.store.stateOf(s.header.id), 'success');
  assert.equal(f.tasks.state().items[0].state, 'result');
  assert.equal(f.transitions.some(row => row.next === 'success'), false);
  assert.equal(f.notify.terminalTimers.size, 0);
  f.dispose();
});

test('049任一后续事件都撤销旧完成判定，await晚回不能改写新状态或持久任务', only049, async () => {
  for (const type of ['todo/write', 'user/message', 'request/header', 'assistant/message', 'tool/call']) {
    const query = deferred(), f = serviceFixture({activity: () => query.promise});
    const s = session('synthetic-invalidated-' + type.replace('/', '-'));
    startResult(f, s);
    f.emit(s, completed(3));
    f.clock.advance(1500);
    assert.ok(f.calls.length >= 1);
    f.emit(s, event(type, 4, {turn: 1, callId: 'synthetic-new-call', name: 'read', arguments: '{}'}));
    const before = f.store.stateOf(s.header.id), taskBefore = f.tasks.state().items[0].state;
    query.resolve([]);
    await settleAsync();
    assert.equal(f.store.stateOf(s.header.id), before, type);
    assert.equal(f.tasks.state().items[0].state, taskBefore, type);
    assert.equal(f.notify.terminalTimers.size, 0, type);
    assert.equal(f.transitions.some(row => row.next === 'success'), false, type);
    f.dispose();
  }
});

test('049中止后同会话新轮次不复用旧票据，旧活动查询晚回不提前提交新轮', only049, async () => {
  const oldQuery = deferred(), newQuery = deferred();
  const f = serviceFixture({activity: (_id, count) => count <= 2 ? oldQuery.promise : newQuery.promise});
  const s = session('synthetic-abort-then-reuse');
  startResult(f, s);
  const firstId = f.tasks.state().items[0].id;
  f.emit(s, completed(3));
  f.clock.advance(1500);
  f.emit(s, event('turn/end', 4, {turn: 1, reason: {kind: 'aborted'}}));
  assert.equal(f.store.has(s.header.id), false);
  assert.equal(f.tasks.state().items[0].state, 'cancelled');
  startResult(f, s, 2, 5);
  const secondId = f.tasks.state().items.find(row => row.active).id;
  assert.notEqual(secondId, firstId);
  f.emit(s, completed(7, 2));
  oldQuery.resolve([]);
  await settleAsync();
  assert.equal(f.store.stateOf(s.header.id), 'result');
  assert.equal(f.tasks.state().items.find(row => row.id === secondId).state, 'result');
  assert.equal(f.notify.terminalTimers.size, 0);
  f.clock.advance(1500);
  newQuery.resolve([]);
  await settleAsync();
  assert.equal(f.store.stateOf(s.header.id), 'success');
  assert.equal(f.tasks.state().items.find(row => row.id === firstId).state, 'cancelled');
  assert.equal(f.tasks.state().items.find(row => row.id === secondId).state, 'success');
  assert.equal(f.transitions.filter(row => row.next === 'success').length, 1);
  f.dispose();
});

test('049完成判定器forget和invalidate在已查询、已取消回调重入时均拒绝ABA', only049, async () => {
  for (const action of ['forget', 'invalidate']) {
    const first = deferred(), second = deferred(), commits = [];
    let count = 0;
    const f = helperFixture(() => ++count === 1 ? first.promise : second.promise);
    f.gate.schedule('synthetic-reused-ticket', () => commits.push('old'));
    f.clock.advance(1500);
    f.gate[action]('synthetic-reused-ticket');
    f.gate.schedule('synthetic-reused-ticket', () => commits.push('new'));
    first.resolve(false);
    await settleAsync();
    assert.deepEqual(commits, [], action);
    assert.equal(f.clock.pending.size, 1, '旧回包不能释放新轮定时器');
    f.clock.advance(1500);
    second.resolve(false);
    await settleAsync();
    assert.deepEqual(commits, ['new'], action);
    f.gate.dispose();
  }
  const commits = [], f = helperFixture(async () => false);
  f.gate.schedule('synthetic-cancelled-timer', () => commits.push('old'));
  const oldCallback = [...f.clock.history.values()][0].fn;
  f.gate.forget('synthetic-cancelled-timer');
  f.gate.schedule('synthetic-cancelled-timer', () => commits.push('new'));
  oldCallback();
  await settleAsync();
  assert.deepEqual(commits, []);
  assert.equal(f.clock.pending.size, 1);
  f.clock.advance(1500);
  await settleAsync();
  assert.deepEqual(commits, ['new']);
  f.gate.dispose();
});

test('049卸载清理待判定和终态计时器，进行中的查询与未来schedule均不能提交', only049, async () => {
  for (const awaitStarted of [false, true]) {
    const query = deferred(), f = serviceFixture({activity: () => query.promise});
    const s = session('synthetic-disposed-' + awaitStarted);
    startResult(f, s);
    f.emit(s, completed(3));
    if (awaitStarted) f.clock.advance(1500);
    f.dispose();
    assert.equal(f.clock.pending.size, 0);
    query.resolve([]);
    await settleAsync();
    assert.equal(f.store.stateOf(s.header.id), 'result');
    assert.equal(f.tasks.state().items[0].state, 'result');
    assert.equal(f.notify.terminalTimers.size, 0);
    assert.equal(f.transitions.some(row => row.next === 'success'), false);
  }
  const commits = [], f = helperFixture(async () => false);
  f.gate.schedule('synthetic-before-dispose', () => commits.push('old'));
  f.gate.dispose();
  f.gate.schedule('synthetic-after-dispose', () => commits.push('new'));
  assert.equal(f.clock.pending.size, 0);
  f.clock.advance(30_000);
  await settleAsync();
  assert.deepEqual(commits, []);
});

function qqView(f, state) {
  return {schemaVersion: 1, application: 'harness', state,
    activeCount: ['thinking', 'working', 'waiting', 'result'].includes(state) ? 1 : 0, at: f.clock.now()};
}

test('049原生完成门不持有QQ槽，双方独立五秒及三十秒寿命、旧回调和任务行互不串扰', only049, async () => {
  const f = serviceFixture(), s = session('synthetic-native-with-qq');
  startResult(f, s);
  const rowId = f.tasks.state().items[0].id;
  f.emit(s, completed(3));
  f.qq.update(qqView(f, 'success'));
  assert.equal(f.snapshot().sessionId, 'codex-pet-qq');
  const qqSuccessCallback = [...f.clock.pending.values()].find(item => item.at === f.clock.now() + 5000).fn;
  f.clock.advance(1500);
  await settleAsync();
  assert.equal(f.store.stateOf(s.header.id), 'success');
  f.qq.update(qqView(f, 'waiting'));
  qqSuccessCallback();
  assert.equal(f.store.stateOf('codex-pet-qq'), 'waiting');
  const qqActiveCallback = [...f.clock.pending.values()].find(item => item.at === f.clock.now() + 30_000).fn;
  f.clock.advance(5000);
  assert.equal(f.store.has(s.header.id), false);
  assert.equal(f.store.stateOf('codex-pet-qq'), 'waiting');
  assert.equal(f.tasks.state().items[0].id, rowId);
  assert.equal(f.tasks.state().items[0].state, 'success');
  f.qq.update(qqView(f, 'success'));
  qqActiveCallback();
  assert.equal(f.store.stateOf('codex-pet-qq'), 'success');
  f.clock.advance(4999);
  assert.equal(f.store.stateOf('codex-pet-qq'), 'success');
  f.clock.advance(1);
  assert.equal(f.store.has('codex-pet-qq'), false);
  f.qq.update(qqView(f, 'waiting'));
  f.clock.advance(29_999);
  assert.equal(f.store.stateOf('codex-pet-qq'), 'waiting');
  f.clock.advance(1);
  assert.equal(f.store.has('codex-pet-qq'), false);
  f.dispose();
  assert.equal(f.clock.pending.size, 0);
});

test('049官方原件、13.14完整任务补丁可升级且重复调用幂等，保留通知闭包与优先级', only049, () => {
  const withRemote = patchHarnessRemoteState(original, {version: '0.4.9'});
  const legacy = patchNativeTaskHost(withRemote);
  const fixed = patchNativeTaskHost(withRemote, {version: '0.4.9'});
  assert.notEqual(fixed, legacy);
  assert.equal(patchNativeTaskHost(legacy, {version: '0.4.9'}), fixed);
  assert.equal(patchNativeTaskHost(fixed, {version: '0.4.9'}), fixed);
  assert.equal(actualFunction(fixed, 'createSessionNotify'), actualFunction(withRemote, 'createSessionNotify'));
  assert.match(fixed, /success: 45/);
  assert.match(actualFunction(fixed, 'createSessionNotify'), /const TERMINAL_KEEP_MS = 5 \* 1e3;/);
  assert.doesNotMatch(fixed, /automationSilent|createScheduleRounds|workSilentRounds|notifySilentRounds/);
  const direct = patchNativeTaskHost(original, {version: '0.4.9'});
  assert.equal(patchNativeTaskHost(direct, {version: '0.4.9'}), direct);
});

test('049完成门须完整成组，半组、重复块与未知函数均拒绝', only049, () => {
  const fixed = patchedHost();
  const legacy = patchNativeTaskHost(patchHarnessRemoteState(original, {version: '0.4.9'}));
  const gate = markedBlock(fixed, gateMark, gateEnd);
  const watch = actualFunction(fixed, 'registerSessionWatch');
  const oldWatch = actualFunction(legacy, 'registerSessionWatch');
  const activity = actualFunction(fixed, 'hasBlockingActivity');
  const oldActivity = actualFunction(original, 'hasBlockingActivity');
  const unknownWatch = replaceExactly(watch, 'function registerSessionWatch(deps) {',
    'function registerSessionWatch(deps) {\n\tvoid "synthetic unknown watcher";');
  const helper = actualFunction(fixed, 'codexPetCreateCompletionSettle049');
  const unknownHelper = helper.replace('{', '{\n void "synthetic unknown helper";');
  const variants = [
    ['只有新watcher', replaceExactly(fixed, gate, '')],
    ['只有新helper', replaceExactly(fixed, watch, oldWatch)],
    ['新watcher混旧schedule口径', replaceExactly(fixed, activity, oldActivity)],
    ['未知完整watcher', replaceExactly(fixed, watch, unknownWatch)],
    ['未知完整helper', replaceExactly(fixed, helper, unknownHelper)],
    ['重复helper块', fixed + '\n' + gate],
    ['重复watcher', fixed + '\n' + watch],
    ['孤立结束标记', legacy + '\n' + gateEnd],
    ['未知原始watcher', replaceExactly(original, actualFunction(original, 'registerSessionWatch'), unknownWatch)],
  ];
  for (const [label, source] of variants) {
    assert.throws(() => patchNativeTaskHost(source, {version: '0.4.9'}), /anchor/, label);
  }
});

test('旧精确版本和未传版本维持既有任务投影，不把049门套到旧版本分支', () => {
  // 这里只验证精确版本路由；不将049夹具冒充旧发布包的运行验收。
  const legacy = patchNativeTaskHost(original);
  for (const version of ['0.4.0', '0.4.1', '0.4.3', '0.4.5', '0.4.6', '0.4.7', '0.4.8']) {
    const result = patchNativeTaskHost(original, {version});
    assert.equal(result, legacy, version);
    assert.equal(result.includes(gateMark), false, version);
    assert.equal(actualFunction(result, 'hasBlockingActivity'), actualFunction(original, 'hasBlockingActivity'));
  }
});

function prepareFixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'harness-completion-049-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const profile = join(root, 'profile'), pkg = join(profile, 'node_modules', 'dsh-pet');
  const bundle = join(root, 'bundle');
  mkdirSync(pkg, {recursive: true});
  mkdirSync(join(bundle, 'runtime'), {recursive: true});
  writeFileSync(join(profile, 'package.json'), '{}');
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({name: 'dsh-pet', version: '0.4.9',
    exports: {'./package.json': './package.json'}}));
  // 每份原件经既有SHA核验后只复制到临时profile，不回写正式依赖或其快照。
  for (const name of Object.keys(UPSTREAM_SHA256_049).filter(name =>
    name === 'lib/index.js' || name === 'lib/client.js' || name.startsWith('runtime/electron-helper/'))) {
    mkdirSync(dirname(join(pkg, name)), {recursive: true});
    writeFileSync(join(pkg, name), readUpstream(name));
  }
  for (const name of ['pet-status-strip.js', 'pet-status-strip.css']) {
    writeFileSync(join(bundle, 'runtime', name), readFileSync(new URL('../src/' + name, import.meta.url)));
  }
  for (const name of ['native-tasks-ui.js', 'native-tasks.css']) {
    writeFileSync(join(bundle, name), readFileSync(new URL('../harness/' + name, import.meta.url)));
  }
  const file = join(pkg, 'lib/index.js'), shared = join(root, 'synthetic-shared-upstream.js');
  linkSync(file, shared);
  return {root, profile, pkg, bundle, file, shared};
}

function prepareChain(f, {legacyTasks = false} = {}) {
  const motion = prepareHarnessDependency({profileDir: f.profile});
  const balance = prepareHarnessBalance({profileDir: f.profile, sourceRoot: f.bundle, locale: 'en', withTasks: true});
  const remote = prepareHarnessRemoteState({profileDir: f.profile});
  if (legacyTasks) {
    writeFileSync(f.file, patchNativeTaskHost(readFileSync(f.file, 'utf8')));
    return {motion, balance, remote};
  }
  const tasks = prepareHarnessTasks({profileDir: f.profile});
  return {motion, balance, remote, tasks};
}

test('049原始及完整13.14产物经真实prepare调用链升级、原子断链、幂等，并执行升级后的闭包', only049, async t => {
  for (const legacyTasks of [false, true]) {
    const f = prepareFixture(t);
    if (legacyTasks) prepareChain(f, {legacyTasks: true});
    const prepared = prepareChain(f);
    assert.equal(prepared.tasks.status, 'updated');
    const source = readFileSync(f.file, 'utf8');
    assert.ok(source.includes(gateMark));
    assert.equal(readFileSync(f.shared, 'utf8'), original);
    assert.notEqual(lstatSync(f.file).ino, lstatSync(f.shared).ino);
    const stableInode = lstatSync(f.file).ino;
    const again = prepareChain(f);
    assert.ok(Object.values(again).every(result => result.status === 'current'));
    assert.equal(readFileSync(f.file, 'utf8'), source);
    assert.equal(lstatSync(f.file).ino, stableInode);
    const runtime = serviceFixture({source, activity: () => [{kind: 'schedule'}]});
    const s = session('synthetic-prepared-' + legacyTasks);
    startResult(runtime, s);
    runtime.emit(s, completed(3));
    assert.equal(runtime.tasks.state().items[0].state, 'result');
    runtime.clock.advance(1500);
    await settleAsync();
    assert.equal(runtime.store.stateOf(s.header.id), 'success');
    assert.equal(runtime.tasks.state().items[0].state, 'success');
    assert.equal(runtime.frames.length, 1);
    runtime.dispose();
  }
});
