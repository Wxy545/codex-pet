import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {tmpdir} from 'node:os';
import {
  normalizeThrowFrameClient049, patchThrowFrameClient049,
  normalizeThrowFrameHelper049, patchThrowFrameHelper049,
} from '../harness/throw-frame-fix-049.mjs';
import {patchChatClient049, patchChatHelper049} from '../harness/chat-layout-fix.mjs';
import {patchPhysicsDefaults040} from '../harness/physics-defaults-fix.mjs';
import {prepareHarnessDependency} from '../harness/motion-fix.mjs';
import {patchHelper049} from '../scripts/prepare-runtime-049.mjs';
import {UPSTREAM_SHA256_049} from '../scripts/upstream-snapshot-049.mjs';
import {readUpstream, upstreamVersion} from './support/harness-upstream.mjs';

const only049 = {skip: upstreamVersion !== '0.4.9'};
const nativeClient = readUpstream('lib/client.js');
const nativeHelper = () => ({
  'shared-core.js': readUpstream('runtime/electron-helper/shared-core.js'),
  'sprite/motion.js': readUpstream('runtime/electron-helper/sprite/motion.js'),
});
const plain = value => JSON.parse(JSON.stringify(value));
const AREA = {x: 0, y: 0, width: 800, height: 600};
const BOUNDS = {minX: 0, maxX: 700, minY: 0, maxY: 543.75};
const NO_GRAVITY = {gx: 0, gy: 0};

function sourceRegion(source, path) {
  const start = source.indexOf('//#region ' + path), end = source.indexOf('//#endregion', start);
  assert.ok(start >= 0 && end > start, path);
  return source.slice(start, end);
}

function actualFunction(source, name) {
  const start = source.indexOf('function ' + name + '('), end = source.indexOf('\n}', start);
  assert.ok(start >= 0 && end > start, name);
  return source.slice(start, end + 2);
}

function desktopPhysics(source) {
  const scope = vm.createContext({});
  // 仅给本测试暴露实际归约器，以回调计数验证提前落定，不改写归约或单步算法。
  assert.equal(source.split('return exports;').length, 2);
  vm.runInContext(source.replace('return exports;', 'exports.testRunThrowSubsteps=runThrowSubsteps;\nreturn exports;'), scope);
  return scope.PetShared;
}

function webPhysics(source, globals = {}) {
  const shared = desktopPhysics(patchThrowFrameHelper049(nativeHelper())['shared-core.js']);
  const scope = vm.createContext({...shared, ...globals});
  const regions = ['constants', 'contact', 'throw'].map(name => sourceRegion(source, 'src/shared/physics/' + name + '.ts'));
  vm.runInContext(regions.join('\n') + '\nglobalThis.physicsApi={throwFrame,throwStep,throwBounds,throwSubsteps,DEFAULT_PHYSICS,runThrowSubsteps};', scope);
  return {scope, api: scope.physicsApi};
}

function surfaces() {
  const helper = patchThrowFrameHelper049(nativeHelper());
  const web = webPhysics(patchThrowFrameClient049(nativeClient));
  return [['desktop', desktopPhysics(helper['shared-core.js'])], ['web', web.api]];
}

function legacyDesktopFrame(api, state, dt, bounds, physics, gravity) {
  // 复现固定049原先的末子步覆盖，只用于证明缺陷场景，终点仍由原生单步函数计算。
  const steps = api.throwSubsteps(state.vx, state.vy, dt);
  let value = api.throwStep(state, dt / steps, bounds, physics, gravity);
  for (let i = 1; i < steps && !value.atRest; i++) value = api.throwStep(value, dt / steps, bounds, physics, gravity);
  return value;
}

function frames() {
  let now = 0, serial = 0;
  const pending = new Map();
  return {
    performance: {now: () => now},
    requestAnimationFrame(callback) {const id = ++serial; pending.set(id, callback); return id;},
    cancelAnimationFrame(id) {pending.delete(id);},
    tick(ms = 16) {now += ms; const batch = [...pending.values()]; pending.clear(); for (const callback of batch) callback(now);},
    get queued() {return pending.size;},
  };
}

function desktopFlight({areas = [AREA], physics} = {}) {
  const fixed = patchThrowFrameHelper049(nativeHelper()), api = desktopPhysics(fixed['shared-core.js']), raf = frames();
  const space = api.throwSpace({areas, panels: areas, size: 100, sideAllow: 0});
  function PetSprite() {}
  const scope = vm.createContext({
    PetSprite, S: api, ...raf, performance: raf.performance,
    requestAnimationFrame: callback => raf.requestAnimationFrame(callback), cancelAnimationFrame: id => raf.cancelAnimationFrame(id),
    VIEW: {w: 800, h: 600}, window: {__dshPetDebug: {}, matchMedia: () => ({matches: false})},
  });
  vm.runInContext(fixed['sprite/motion.js'], scope);
  const landings = [], poses = [];
  const sprite = Object.assign(new PetSprite(), {
    throwToken: 0, throwRef: null, throwState: null, squashToken: 0, squashRef: null,
    size: 100, halfW: 50, halfH: 28.125, bottomPad: 0, front: 0, facing: 'left', others: {},
    videoA: {style: {transform: '', transformOrigin: ''}}, videoB: {style: {transform: '', transformOrigin: ''}},
    physics: {...api.DEFAULT_PHYSICS, petCollision: false, ...physics},
    stopDragFollow() {}, stopMove() {}, throwSpaceOf: () => space,
    sendBounds(x, y) {this.pos = {x, y}; poses.push({x, y});},
  });
  const realSquash = sprite.startSquash;
  sprite.startSquash = function(element, depth) {landings.push(depth); return realSquash.call(this, element, depth);};
  return {api, raf, sprite, poses, landings, stop() {sprite.stopThrow(); sprite.stopSquash();}};
}

function browserFlight() {
  const source = patchThrowFrameClient049(nativeClient), raf = frames();
  const {scope, api} = webPhysics(source, {
    performance: raf.performance,
    requestAnimationFrame: callback => raf.requestAnimationFrame(callback), cancelAnimationFrame: id => raf.cancelAnimationFrame(id),
  });
  vm.runInContext(actualFunction(source, 'integrateFlight') + '\n' + actualFunction(source, 'createPetCollision') +
    '\nconst MAX_HELD_SPEED=6e3;\n' + actualFunction(source, 'createFlight') + '\nglobalThis.makeFlight=createFlight;', scope);
  const root = {style: {}}, landings = [], impacts = [], finals = [];
  let box;
  const flight = scope.makeFlight({
    root: () => root, box: () => box, setBox: value => {box = value;},
    metrics: () => ({size: 100, halfW: 50, halfH: 28.125, sideAllow: 0, bottomPad: 0}),
    viewport: () => ({width: 800, height: 600}), physics: () => ({...api.DEFAULT_PHYSICS, petCollision: false}),
    arena: () => ({slots: {}}), petId: 'synthetic-pet', commitLive() {}, commitFinal: value => finals.push(value),
    onLanding: value => landings.push(value), onImpact: value => impacts.push(plain(value)),
  });
  return {flight, raf, landings, impacts, finals, box: () => box};
}

test('049单子步与原生单步逐位等价，dt按原上限夹取，提前落定不继续积分', only049, () => {
  for (const [surface, api] of surfaces()) {
    const state = {x: 200, y: 300, vx: 300, vy: -200};
    assert.equal(api.throwSubsteps(state.vx, state.vy, 1 / 60), 1);
    assert.deepEqual(plain(api.throwFrame(state, 1 / 60, BOUNDS)), plain(api.throwStep(state, 1 / 60, BOUNDS)), surface);
    const fast = {x: 400, y: 200, vx: 2400, vy: 0};
    for (const dt of [5, 1000]) assert.deepEqual(plain(api.throwFrame(fast, dt, BOUNDS)), plain(api.throwFrame(fast, .05, BOUNDS)), surface);
    assert.deepEqual(plain(api.throwFrame(fast, -1, BOUNDS)), plain(api.throwFrame(fast, 0, BOUNDS)), surface);
    const run = api.runThrowSubsteps ?? api.testRunThrowSubsteps;
    let elapsed = 0, frameSteps = 0;
    const longest = run(fast, .05, (current, dt) => {
      elapsed += dt; frameSteps++;
      return api.throwStep(current, dt, BOUNDS);
    });
    assert.equal(frameSteps, api.throwSubsteps(fast.vx, fast.vy, .05));
    assert.ok(Math.abs(elapsed - .05) < 1e-12, '最长有效帧总积分时间保持50ms');
    assert.deepEqual(plain(longest), plain(api.throwFrame(fast, .05, BOUNDS)), surface);
    let calls = 0;
    const first = {x: 0, y: 0, vx: 0, vy: 0, bounced: true, atRest: true, hit: {edge: 'left', speed: 2400}, contacts: ['left']};
    const ended = run(fast, .05, () => {calls++; assert.equal(calls, 1, '已落定后不得再调用下一子步'); return first;});
    assert.equal(calls, 1);
    assert.deepEqual(plain(ended), first);
  }
  const api = desktopPhysics(patchThrowFrameHelper049(nativeHelper())['shared-core.js']);
  const space = api.throwSpace({areas: [AREA], size: 100, sideAllow: 0});
  const state = {x: 200, y: 300, vx: 300, vy: -200};
  assert.deepEqual(plain(api.throwFrameRegion(state, 1 / 60, space)), plain(api.throwStepRegion(state, 1 / 60, space)));
});

test('049高速先碰墙与地面后离边，帧级保留bounced、最重hit与去重contacts', only049, () => {
  for (const [surface, api] of surfaces()) {
    const physics = {...api.DEFAULT_PHYSICS, groundFriction: 0};
    const state = {x: 2, y: 200, vx: -2400, vy: 0};
    const legacy = legacyDesktopFrame(api, state, 1 / 60, BOUNDS, physics, NO_GRAVITY);
    assert.equal(legacy.hit, null, '旧末子步覆盖必须确实复现漏报场景');
    assert.equal(legacy.bounced, false);
    const wall = api.throwFrame(state, 1 / 60, BOUNDS, physics, NO_GRAVITY);
    assert.ok(wall.x > 15, surface);
    assert.equal(wall.bounced, true);
    assert.deepEqual(plain(wall.hit), {edge: 'left', speed: 2400});
    assert.deepEqual(plain(wall.contacts), ['left']);
    assert.equal(wall.atRest, false);
    const corner = api.throwFrame({x: 2, y: BOUNDS.maxY - 6, vx: -1800, vy: 2400}, 1 / 60, BOUNDS, physics, NO_GRAVITY);
    assert.ok(corner.y < BOUNDS.maxY - 1, surface);
    assert.equal(corner.bounced, true);
    assert.deepEqual(plain(corner.hit), {edge: 'floor', speed: 2400});
    assert.deepEqual(new Set(corner.contacts), new Set(['left', 'floor']));
    const repeated = api.throwFrame({x: 5, y: 100, vx: 2400, vy: 0}, .05,
      {...BOUNDS, maxX: 10}, {...physics, restitution: 1}, NO_GRAVITY);
    assert.equal(repeated.contacts.length, new Set(repeated.contacts).size);
    assert.deepEqual(new Set(repeated.contacts), new Set(['left', 'right']));
  }
});

test('049真实桌面高速砸地与网页flight均触发一次落地，弹离后再次落回可重触发', only049, () => {
  const desktop = desktopFlight();
  desktop.sprite.startThrow(400, BOUNDS.maxY - 2.5, 0, 2400);
  desktop.raf.tick();
  assert.ok(desktop.poses.at(-1).y < BOUNDS.maxY - 10);
  assert.deepEqual(desktop.landings, [desktop.api.SQ_MAX_SQUASH]);
  desktop.raf.tick();
  assert.match(desktop.sprite.videoA.style.transform, /^scaleY\(/, '执行原生CSS挤压曲线，不只验证回调');
  assert.equal(desktop.sprite.videoA.style.transformOrigin, 'bottom');
  for (let i = 0; i < 250 && desktop.landings.length < 2; i++) desktop.raf.tick();
  assert.equal(desktop.landings.length, 2);
  desktop.stop();
  assert.equal(desktop.raf.queued, 0);
  const browser = browserFlight();
  browser.flight.start(400, BOUNDS.maxY - 2.5, 0, 2400);
  browser.raf.tick();
  assert.ok(browser.box().y < BOUNDS.maxY - 10);
  assert.deepEqual(browser.landings, [2400]);
  assert.equal(browser.impacts.length, 1);
  assert.equal(browser.impacts[0].kind, 'floor');
  assert.ok(browser.impacts[0].speed >= 2400);
  for (let i = 0; i < 250 && browser.landings.length < 2; i++) browser.raf.tick();
  assert.equal(browser.landings.length, 2);
  browser.flight.stop();
  assert.equal(browser.raf.queued, 0);
});

test('049贴地滑行与收敛微跳不连发挤压，纵向双屏屏缝无floor不误触', only049, () => {
  const desktop = desktopFlight();
  desktop.sprite.startThrow(200, BOUNDS.maxY - .8, 500, 0);
  for (let i = 0; i < 400 && desktop.raf.queued; i++) desktop.raf.tick();
  assert.equal(desktop.sprite.throwRef, null);
  assert.equal(desktop.landings.length, 1);
  desktop.stop();
  const browser = browserFlight();
  browser.flight.start(200, BOUNDS.maxY - .8, 500, 0);
  for (let i = 0; i < 400 && browser.raf.queued; i++) browser.raf.tick();
  assert.equal(browser.finals.length, 1);
  assert.equal(browser.landings.length, 1);
  browser.flight.stop();
  const areas = [{x: 0, y: 0, width: 800, height: 300}, {x: 0, y: 300, width: 800, height: 300}];
  const seam = desktopFlight({areas});
  const space = seam.api.throwSpace({areas, panels: areas, size: 100, sideAllow: 0});
  const crossing = seam.api.throwFrameRegion({x: 200, y: 240, vx: 0, vy: 1000}, .016, space);
  assert.equal(crossing.contacts.includes('floor'), false);
  seam.sprite.startThrow(200, 240, 0, 1000);
  for (let i = 0; i < 6; i++) seam.raf.tick();
  assert.ok(seam.poses.at(-1).y > 300);
  assert.deepEqual(seam.landings, []);
  seam.stop();
});

test('049throw原件与旧完整聊天/物理缺省可升级，归一化仅移除本轮组且幂等', only049, () => {
  const raw = {...nativeHelper(), 'sprite.js': readUpstream('runtime/electron-helper/sprite.js'), 'sprite/menu.js': readUpstream('runtime/electron-helper/sprite/menu.js'), 'sentinel': 'keep'};
  const oldHelper = patchChatHelper049(raw, {locale: 'en'});
  oldHelper['shared-core.js'] = patchPhysicsDefaults040(oldHelper['shared-core.js']);
  const fixed = patchThrowFrameHelper049(oldHelper);
  assert.deepEqual(normalizeThrowFrameHelper049(fixed), oldHelper);
  assert.deepEqual(patchThrowFrameHelper049(fixed), fixed);
  assert.equal(fixed.sentinel, 'keep');
  assert.equal(fixed['sprite.js'], oldHelper['sprite.js']);
  const oldClient = patchChatClient049(patchPhysicsDefaults040(nativeClient), {locale: 'en'});
  const client = patchThrowFrameClient049(oldClient);
  assert.equal(normalizeThrowFrameClient049(client), oldClient);
  assert.equal(patchThrowFrameClient049(client), client);
  assert.equal(normalizeThrowFrameClient049(oldClient), oldClient);
  assert.deepEqual(normalizeThrowFrameHelper049(raw), raw);
});

test('049新完整物理组穿过真实Harness prepare与独立helper链仍幂等，旧完整组可就地升级', only049, t => {
  const root = mkdtempSync(join(tmpdir(), 'harness-throw-frame-049-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const profile = join(root, 'profile'), pkg = join(profile, 'node_modules', 'dsh-pet');
  mkdirSync(pkg, {recursive: true});
  writeFileSync(join(profile, 'package.json'), '{}');
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({name: 'dsh-pet', version: '0.4.9', exports: {'./package.json': './package.json'}}));
  // 只在隔离临时目录走实际准备入口，所有输入均由固定官方SHA原件取得。
  const names = Object.keys(UPSTREAM_SHA256_049).filter(name =>
    name === 'lib/client.js' || name === 'lib/index.js' || name.startsWith('runtime/electron-helper/'));
  for (const name of names) {
    mkdirSync(dirname(join(pkg, name)), {recursive: true});
    writeFileSync(join(pkg, name), readUpstream(name));
  }
  assert.equal(prepareHarnessDependency({profileDir: profile, locale: 'en'}).status, 'updated');
  const read = name => readFileSync(join(pkg, name), 'utf8');
  const complete = Object.fromEntries(names.map(name => [name, read(name)]));
  assert.match(complete['runtime/electron-helper/shared-core.js'], /exports\.throwFrameRegion = throwFrameRegion/);
  assert.match(complete['runtime/electron-helper/sprite/motion.js'], /S\.throwFrameRegion\(state, dt/);
  assert.match(complete['lib/client.js'], /return throwFrame\(state, dt/);
  assert.equal(prepareHarnessDependency({profileDir: profile}).status, 'current');
  for (const name of names) assert.equal(read(name), complete[name], name);
  // 仅移除本轮已知组来代表旧完整维护产物；聊天、语言、语音边界等组继续保留。
  const helper = normalizeThrowFrameHelper049({
    'shared-core.js': complete['runtime/electron-helper/shared-core.js'],
    'sprite/motion.js': complete['runtime/electron-helper/sprite/motion.js'],
  });
  for (const [name, value] of Object.entries(helper)) writeFileSync(join(pkg, 'runtime/electron-helper', name), value);
  writeFileSync(join(pkg, 'lib/client.js'), normalizeThrowFrameClient049(complete['lib/client.js']));
  assert.equal(prepareHarnessDependency({profileDir: profile}).status, 'updated');
  for (const name of names) assert.equal(read(name), complete[name], name);
  assert.equal(prepareHarnessDependency({profileDir: profile}).status, 'current');
  const official = Object.fromEntries(names.filter(name => name.startsWith('runtime/electron-helper/'))
    .map(name => [name.slice('runtime/electron-helper/'.length), readUpstream(name)]));
  const standalone = patchHelper049(official);
  assert.deepEqual(patchHelper049(standalone), standalone);
  assert.match(standalone['sprite/motion.js'], /S\.throwFrameRegion\(state, dt/);
});

test('049throw消费者/归约/导出必须成组，未知函数和重复实现不能靠相同锚点升级', only049, () => {
  const raw = nativeHelper(), fixed = patchThrowFrameHelper049(raw), client = patchThrowFrameClient049(nativeClient);
  const mixed = [
    {...fixed, 'shared-core.js': raw['shared-core.js']},
    {...fixed, 'sprite/motion.js': raw['sprite/motion.js']},
    {...fixed, 'shared-core.js': fixed['shared-core.js'].replace('exports.throwFrameRegion = throwFrameRegion\n', '')},
    {...fixed, 'shared-core.js': fixed['shared-core.js'].replace('if (res.bounced) bounced = true;', 'if (res.bounced) bounced = false;')},
    {...fixed, 'sprite/motion.js': fixed['sprite/motion.js'].replace('  startThrow(px, py, vx, vy) {', '  startThrow(px, py, vx, vy) {\n    void "synthetic unknown";')},
    {...raw, 'shared-core.js': raw['shared-core.js'].replace('vx += g.gx * dt;', 'vx += g.gx * dt * 2;')},
  ];
  for (const value of mixed) {
    assert.throws(() => patchThrowFrameHelper049(value), /anchor-mismatch/);
    assert.throws(() => normalizeThrowFrameHelper049(value), /anchor-mismatch/);
  }
  for (const value of [
    client.replace(actualFunction(client, 'integrateFlight'), actualFunction(nativeClient, 'integrateFlight')),
    client.replace('function createFlight(deps) {', 'function createFlight(deps) {\n\tvoid "synthetic unknown";'),
    client.replace('const runThrowSubsteps = (', 'const unknownThrowSubsteps = ('),
    client + '\n' + actualFunction(client, 'integrateFlight'),
  ]) {
    assert.notEqual(value, client);
    assert.throws(() => patchThrowFrameClient049(value), /anchor-mismatch/);
    assert.throws(() => normalizeThrowFrameClient049(value), /anchor-mismatch/);
  }
});
