import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readUpstream, upstreamVersion} from './support/harness-upstream.mjs';
import {patchHarnessRemoteState} from '../harness/native-remote-state.mjs';
import {createNativeTaskStore} from '../harness/native-tasks.mjs';

const original = readUpstream('lib/index.js');
const only049 = {skip: upstreamVersion !== '0.4.9'};
const remoteMarker = '/* codex-pet-native-remote-state-v1 */';
const remoteEnd = '/* /codex-pet-native-remote-state-v1 */';

function replaceExactly(source, before, after) {
  assert.equal(source.split(before).length, 2, '夹具替换必须唯一命中');
  return source.replace(before, after);
}

function actualFunction(source, name) {
  let start = source.indexOf('function ' + name + '(');
  if (source.slice(start - 6, start) === 'async ') start -= 6;
  const end = source.indexOf('\n}', start) + 2;
  assert.ok(start >= 0 && end > start, '实际函数必须存在');
  return source.slice(start, end);
}

function priorityBlock(source) {
  const start = source.indexOf('const WORK_STATUS_PRIORITY = {');
  const end = source.indexOf('\n};', start) + 3;
  assert.ok(start >= 0 && end > start);
  return source.slice(start, end);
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
    clearTimeout(id) { pending.delete(id); },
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

function serviceFixture(source = patchHarnessRemoteState(original, {version: '0.4.9'})) {
  const clock = clockFixture(), services = {}, disposers = [], published = [];
  const tasks = createNativeTaskStore({now: clock.now});
  services.codexPetHarnessTasks = tasks;
  const start = source.indexOf('const WORK_STATUS_PRIORITY =');
  const end = source.indexOf('//#endregion', source.indexOf('var WorkStatusStore = class'));
  const remoteStart = source.indexOf(remoteMarker), remoteStop = source.indexOf(remoteEnd, remoteStart);
  assert.ok(start >= 0 && end > start && remoteStart >= 0 && remoteStop > remoteStart);
  const context = {
    Date: class extends Date {static now() {return clock.now();}},
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    ctx: {
      provide(name, service) {services[name] = service;},
      get(name) {return services[name];},
      effect(setup) {disposers.push(setup());},
    },
    state: {writeSection() {}},
    published,
    // 仅执行状态与清理闭包；通知外发不在本夹具范围。
    hasBlockingActivity: () => false,
    reduceNotifyFrame: () => null,
    withSessionId: frame => frame,
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start, end) + '\n' + actualFunction(source, 'createSessionNotify') + `
var workStatus = new WorkStatusStore();
var publishWorkStatus = () => published.push({...workStatus.snapshot()});
var notify = createSessionNotify({ctx, state, workStatus, publishWorkStatus});
` + source.slice(remoteStart, remoteStop), context);
  return {
    clock,
    store: context.workStatus,
    notify: context.notify,
    qq: services.codexPetQQState,
    tasks,
    published,
    snapshot: () => JSON.parse(JSON.stringify(context.workStatus.snapshot())),
    dispose() {for (const dispose of disposers) dispose();},
  };
}

function qqView(fixture, state) {
  return {schemaVersion: 1, application: 'harness', state,
    activeCount: ['thinking', 'working', 'waiting', 'result'].includes(state) ? 1 : 0,
    at: fixture.clock.now()};
}

test('049原生成功可盖过另一工作会话，待确认和错误仍优先，五秒后归还工作态', only049, () => {
  const f = serviceFixture();
  f.store.setState('native-running', 'working', 1);
  f.store.setTask('native-running', 'Synthetic ongoing task');
  f.store.setState('native-completed', 'success', 2);
  f.notify.scheduleTerminalCleanup('native-completed');
  assert.equal(f.snapshot().state, 'success');
  assert.equal(f.snapshot().sessionId, 'native-completed');

  f.store.setState('native-error', 'error', 3);
  assert.equal(f.snapshot().state, 'error');
  f.store.setState('native-waiting', 'waiting', 4);
  assert.equal(f.snapshot().state, 'waiting');
  f.store.clear('native-waiting');
  assert.equal(f.snapshot().state, 'error');
  f.store.clear('native-error');
  assert.equal(f.snapshot().state, 'success');

  f.clock.advance(4999);
  assert.equal(f.snapshot().state, 'success');
  f.clock.advance(1);
  assert.equal(f.store.has('native-completed'), false);
  assert.equal(f.snapshot().state, 'working');
  assert.equal(f.snapshot().sessionId, 'native-running');
  assert.equal(f.snapshot().task, 'Synthetic ongoing task');
  assert.equal(f.notify.terminalTimers.size, 0);
});

test('049同会话恢复working后撤销终态清理，迟到旧回调不删除新工作与缓存', only049, () => {
  const f = serviceFixture(), id = 'native-resumed';
  f.store.setState(id, 'success', 1);
  f.notify.scheduleTerminalCleanup(id);
  const oldTimer = f.notify.terminalTimers.get(id), oldCallback = f.clock.history.get(oldTimer).fn;
  f.clock.advance(1000);
  f.store.setState(id, 'working', 2);
  f.store.setTask(id, 'Synthetic resumed task');
  f.notify.turnFlags.set(id, {goalRound: false, closing: null});
  f.notify.lastTodoText.set(id, 'Synthetic resumed todo');
  f.notify.cancelTerminalCleanup(id);
  assert.equal(f.clock.pending.has(oldTimer), false);
  oldCallback();
  f.clock.advance(5000);
  assert.equal(f.snapshot().state, 'working');
  assert.equal(f.snapshot().task, 'Synthetic resumed task');
  assert.equal(f.notify.turnFlags.has(id), true);
  assert.equal(f.notify.lastTodoText.get(id), 'Synthetic resumed todo');
});

test('049原生success和error清理仅删除本会话，其他状态与任务列表保留', only049, () => {
  for (const terminal of ['success', 'error']) {
    const f = serviceFixture(), ended = 'native-ended-' + terminal;
    const session = {header: {id: 'synthetic-native-task', cwd: 'C:/synthetic/project'}};
    f.tasks.observe(session, {type: 'turn/start', seq: 1, data: {turn: 1}});
    const taskId = f.tasks.state().items[0].id;
    f.store.setState('native-running', 'working', 1);
    f.store.setTask('native-running', 'Synthetic current task');
    f.store.setState(ended, terminal, 2);
    f.notify.turnFlags.set(ended, {goalRound: false, closing: null});
    f.notify.lastTodoText.set(ended, 'Synthetic completed todo');
    f.notify.toolsInFlight.set(ended, new Map());
    f.notify.scheduleTerminalCleanup(ended);
    f.clock.advance(5000);
    assert.equal(f.store.has(ended), false);
    assert.equal(f.notify.turnFlags.has(ended), false);
    assert.equal(f.notify.lastTodoText.has(ended), false);
    assert.equal(f.notify.toolsInFlight.has(ended), false);
    assert.equal(f.snapshot().sessionId, 'native-running');
    assert.equal(f.snapshot().task, 'Synthetic current task');
    assert.equal(f.tasks.state().items.length, 1);
    assert.equal(f.tasks.state().items[0].id, taskId);
  }
});

test('049 QQ成功保持独立五秒寿命，清理、空闲和卸载只释放自己的槽', only049, () => {
  const f = serviceFixture();
  const session = {header: {id: 'synthetic-retained-task', cwd: 'C:/synthetic/project'}};
  f.tasks.observe(session, {type: 'turn/start', seq: 1, data: {turn: 1}});
  const taskId = f.tasks.state().items[0].id;
  f.store.setState('native-running', 'working', 1);
  f.store.setTask('native-running', 'Synthetic native task');
  assert.equal(f.qq.update(qqView(f, 'success')), true);
  assert.equal(f.snapshot().state, 'success');
  assert.equal(f.snapshot().sessionId, 'codex-pet-qq');
  f.store.setState('native-error', 'error', 2);
  assert.equal(f.snapshot().state, 'error');
  f.store.setState('native-waiting', 'waiting', 3);
  assert.equal(f.snapshot().state, 'waiting');
  f.store.clear('native-waiting');
  assert.equal(f.snapshot().state, 'error');
  f.store.clear('native-error');
  assert.equal(f.snapshot().state, 'success');
  f.clock.advance(4999);
  assert.equal(f.snapshot().state, 'success');
  f.clock.advance(1);
  assert.equal(f.store.has('codex-pet-qq'), false);
  assert.equal(f.snapshot().sessionId, 'native-running');
  for (const terminal of ['success', 'error']) {
    f.qq.update(qqView(f, terminal));
    f.qq.update(qqView(f, 'idle'));
    assert.equal(f.snapshot().sessionId, 'native-running');
  }
  f.qq.update(qqView(f, 'waiting'));
  f.dispose();
  assert.equal(f.snapshot().state, 'working');
  assert.equal(f.snapshot().task, 'Synthetic native task');
  assert.equal(f.tasks.state().items[0].id, taskId);
  assert.equal(f.clock.pending.size, 0);
});

test('049 QQ活动仍保留三十秒且旧世代回调不能清理新状态', only049, () => {
  const f = serviceFixture();
  f.store.setState('native-running', 'working', 1);
  f.qq.update(qqView(f, 'waiting'));
  const oldActive = [...f.clock.pending.values()][0].fn;
  f.clock.advance(1000);
  f.qq.update(qqView(f, 'success'));
  oldActive();
  assert.equal(f.snapshot().state, 'success');
  const oldTerminal = [...f.clock.pending.values()][0].fn;
  f.qq.update(qqView(f, 'waiting'));
  oldTerminal();
  assert.equal(f.snapshot().state, 'waiting');
  f.clock.advance(29_999);
  assert.equal(f.snapshot().state, 'waiting');
  f.clock.advance(1);
  assert.equal(f.store.has('codex-pet-qq'), false);
  assert.equal(f.snapshot().sessionId, 'native-running');
});

test('049外部api写入保持原契约，五秒后仍存在且仅DELETE释放自己的槽', only049, async () => {
  const source = patchHarnessRemoteState(original, {version: '0.4.9'}), f = serviceFixture(source);
  const route = vm.runInNewContext('(' + actualFunction(source, 'handleStateRoutes') + ')', {
    Buffer,
    HOST_WORK_STATUS_STATES: ['thinking', 'working', 'waiting', 'result', 'success', 'error'],
    TASK_TEXT_MAX: 40,
    okResult: obj => ({kind: 'json', status: 200, obj}),
  });
  let seq = 0;
  const deps = {EXTERNAL_WORK_SESSION: 'api', ctx: {}, nextExternalWorkSeq: () => ++seq,
    workStatus: f.store, state: {}, publishWorkStatus() {}};
  f.store.setState('native-running', 'working', 1);
  f.store.setTask('native-running', 'Synthetic native task');
  const posted = await route(deps, {rest: 'work-status', method: 'POST',
    body: JSON.stringify({state: 'success', task: 'Synthetic external task'})});
  assert.equal(posted.status, 200);
  assert.equal(f.snapshot().sessionId, 'api');
  assert.equal(f.notify.terminalTimers.size, 0);
  f.clock.advance(60_000);
  assert.equal(f.store.stateOf('api'), 'success');
  assert.equal(f.snapshot().task, 'Synthetic external task');
  const deleted = await route(deps, {rest: 'work-status', method: 'DELETE'});
  assert.equal(deleted.status, 204);
  assert.equal(f.store.has('api'), false);
  assert.equal(f.snapshot().sessionId, 'native-running');
  assert.equal(f.snapshot().task, 'Synthetic native task');
});

test('049原件和旧完整QQ产物均能升级且重复调用幂等', only049, () => {
  const fixed = patchHarnessRemoteState(original, {version: '0.4.9'});
  const legacy = patchHarnessRemoteState(original);
  assert.notEqual(fixed, legacy);
  assert.equal(patchHarnessRemoteState(legacy, {version: '0.4.9'}), fixed);
  assert.equal(patchHarnessRemoteState(fixed, {version: '0.4.9'}), fixed);
  const oldDisposer = replaceExactly(legacy,
    'ctx.effect(() => () => { codexPetQQDisposed = true; codexPetQQClear(); });',
    'ctx.on("dispose", () => { codexPetQQDisposed = true; codexPetQQClear(); });');
  assert.equal(patchHarnessRemoteState(oldDisposer, {version: '0.4.9'}), fixed);
});

test('049优先级和寿命必须完整成组，拒绝半组、数字混装及未知完整函数', only049, () => {
  const fixed = patchHarnessRemoteState(original, {version: '0.4.9'});
  const notify = actualFunction(fixed, 'createSessionNotify');
  const unknownNotify = replaceExactly(notify,
    'if (terminalTimers.has(sessionId)) return;',
    'if (terminalTimers.has(sessionId)) return;\n\t\tvoid 0;');
  const variants = [
    ['只有新优先级', replaceExactly(fixed, notify, actualFunction(original, 'createSessionNotify'))],
    ['只有新寿命', replaceExactly(fixed, priorityBlock(fixed), priorityBlock(original))],
    ['未知优先级', replaceExactly(fixed, 'success: 45', 'success: 46')],
    ['旧寿命混新注释', replaceExactly(fixed, 'const TERMINAL_KEEP_MS = 5 * 1e3;', 'const TERMINAL_KEEP_MS = 60 * 1e3;')],
    ['未知完整函数', replaceExactly(fixed, notify, unknownNotify)],
    ['重复优先级块', fixed + '\n' + priorityBlock(fixed)],
    ['重复清理函数', fixed + '\n' + notify],
  ];
  for (const [label, source] of variants) {
    assert.throws(() => patchHarnessRemoteState(source, {version: '0.4.9'}), /anchor/, label);
  }
});

test('旧版本分支继续只接既有QQ块，不要求049工作状态布局', () => {
  // 此处只验版本分支，不把合成片段当作旧版原生运行验收。
  const synthetic = 'function apply(ctx){\nconst { publishWorkStatus, stopWorkStatusFlush } = workStatusBridge;\n}\n' +
    'function project(){const sessionId = snap.sessionId === null || snap.sessionId === EXTERNAL_WORK_SESSION ? null : snap.sessionId;}';
  const legacy = patchHarnessRemoteState(synthetic);
  for (const version of ['0.4.0', '0.4.1', '0.4.3', '0.4.5', '0.4.6', '0.4.7', '0.4.8']) {
    assert.equal(patchHarnessRemoteState(synthetic, {version}), legacy, version);
  }
});
