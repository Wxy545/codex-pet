import {lstatSync, fstatSync, openSync, closeSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync, existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createHash, randomUUID} from 'node:crypto';
import {basename, dirname, isAbsolute, join, relative, sep} from 'node:path';

// 0.4.0 的 lookup 已不持有 ctx/workStatus；挂在真正的宿主装配根，避免解析通过但运行时未定义。
const ANCHOR = 'const { publishWorkStatus, stopWorkStatusFlush } = workStatusBridge;';
const MARKER = '/* codex-pet-native-remote-state-v1 */';
const END = '/* /codex-pet-native-remote-state-v1 */';
const inside = (root, file) => {const path = relative(root, file); return !isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep);};
const same = (left, right) => process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;

// 择取 2e458272：原生完成态短暂提示后交还进行中的会话，不改变独立 Codex/WorkBuddy 的聚合策略。
const WORK_PRIORITY_049 = `const WORK_STATUS_PRIORITY = {
\twaiting: 60,
\terror: 50,
\tworking: 40,
\tthinking: 30,
\tresult: 25,
\tsuccess: 20
};`;
const WORK_PRIORITY_FIXED_049 = `const WORK_STATUS_PRIORITY = {
\twaiting: 60,
\terror: 50,
\tsuccess: 45,
\tworking: 40,
\tthinking: 30,
\tresult: 25
};`;
const SESSION_NOTIFY_049 = 'function createSessionNotify(deps) {';
const SESSION_NOTIFY_SHA_049 = '1ce45e925976d850ff89c22d9ba11dfeb5492d3142df1c94a05bab3ac770058d';
const SESSION_NOTIFY_FIXED_SHA_049 = 'f63f967a53bcd6e8f78f69bad92a7da44c1d9f1ff49a0b96c527524936da0229';

function patchWorkStatus049(source) {
  const fail = () => { throw Error('harness-work-status-049-anchor-mismatch'); };
  const count = text => source.split(text).length - 1;
  if (count('const WORK_STATUS_PRIORITY = {') !== 1 || count(SESSION_NOTIFY_049) !== 1 || count('const TERMINAL_KEEP_MS = ') !== 1) fail();
  const original = count(WORK_PRIORITY_049), patched = count(WORK_PRIORITY_FIXED_049);
  if (original + patched !== 1) fail();
  const start = source.indexOf(SESSION_NOTIFY_049), end = source.indexOf('\n}', start);
  if (end < 0) fail();
  const sessionNotify = source.slice(start, end + 2);
  const digest = createHash('sha256').update(sessionNotify).digest('hex');
  const originalSession = digest === SESSION_NOTIFY_SHA_049, patchedSession = digest === SESSION_NOTIFY_FIXED_SHA_049;
  // 两项必须一起升级：只提升优先级会让旧 60 秒完成态持续盖住长任务；半补丁和未知闭包均停止。
  if ((!originalSession && !patchedSession) || (original === 1) !== originalSession || (patched === 1) !== patchedSession) fail();
  if (patchedSession) return source;
  const fixedSession = sessionNotify
    .replace('约 60s 后清掉该会话条目', '约 5s 后清掉该会话条目')
    .replace('const TERMINAL_KEEP_MS = 60 * 1e3;', 'const TERMINAL_KEEP_MS = 5 * 1e3;');
  if (createHash('sha256').update(fixedSession).digest('hex') !== SESSION_NOTIFY_FIXED_SHA_049) fail();
  return source.replace(WORK_PRIORITY_049, () => WORK_PRIORITY_FIXED_049).replace(sessionNotify, () => fixedSession);
}

// 此函数同时嵌入固定版本宿主：只接受状态元数据，不接受正文、会话标识或外部任务文案。
function normalizeRemoteQQView(value, now = Date.now()) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 5 || Object.keys(value).some(key => !['schemaVersion', 'application', 'state', 'activeCount', 'at'].includes(key))) return null;
  if (value.schemaVersion !== 1 || value.application !== 'harness' || !['idle', 'thinking', 'working', 'waiting', 'result', 'success', 'error'].includes(value.state)) return null;
  const busy = ['thinking', 'working', 'waiting', 'result'].includes(value.state);
  if (!Number.isSafeInteger(value.activeCount) || value.activeCount < 0 || value.activeCount > 32 || (busy ? value.activeCount === 0 : value.activeCount !== 0)) return null;
  const ttl = value.state === 'success' || value.state === 'error' ? 5000 : 30000;
  if (!Number.isSafeInteger(value.at) || value.at < 0 || value.at > now || now - value.at > ttl) return null;
  return {schemaVersion: 1, application: 'harness', state: value.state, activeCount: value.activeCount, at: value.at};
}

function remoteStateBlock() {
  return MARKER + '\n' + `const codexPetNormalizeQQView = ${normalizeRemoteQQView.toString()};
  const codexPetQQSlot = "codex-pet-qq";
  let codexPetQQTimer = null, codexPetQQSeq = 0, codexPetQQGeneration = 0, codexPetQQLastAt = -1, codexPetQQDisposed = false;
  const codexPetQQClear = () => {
    codexPetQQGeneration++;
    if (codexPetQQTimer !== null) { clearTimeout(codexPetQQTimer); codexPetQQTimer = null; }
    if (workStatus.clear(codexPetQQSlot)) publishWorkStatus();
  };
  ctx.provide("codexPetQQState", { update(view) {
    if (codexPetQQDisposed) return false;
    const valid = codexPetNormalizeQQView(view);
    if (!valid) { codexPetQQClear(); return false; }
    if (valid.at < codexPetQQLastAt) return false;
    codexPetQQLastAt = valid.at;
    if (valid.state === "idle") { codexPetQQClear(); return true; }
    if (codexPetQQTimer !== null) clearTimeout(codexPetQQTimer);
    const ticket = ++codexPetQQGeneration;
    workStatus.setState(codexPetQQSlot, valid.state, ++codexPetQQSeq);
    workStatus.setTask(codexPetQQSlot, null);
    publishWorkStatus();
    const ttl = valid.state === "success" || valid.state === "error" ? 5000 : 30000;
    codexPetQQTimer = setTimeout(() => { if (ticket === codexPetQQGeneration) codexPetQQClear(); }, Math.max(0, valid.at + ttl - Date.now()));
    codexPetQQTimer?.unref?.();
    return true;
  } });
  ctx.effect(() => () => { codexPetQQDisposed = true; codexPetQQClear(); });
` + END + '\n';
}

export function patchHarnessRemoteState(input, {version} = {}) {
  let source = input.replaceAll('\r\n', '\n');
  if (version === '0.4.9') source = patchWorkStatus049(source);
  // 0.4.1工作气泡会跳转所属会话；QQ状态槽并非原生会话，不能生成虚假的跳转目标。
  const focusBefore = 'const sessionId = snap.sessionId === null || snap.sessionId === EXTERNAL_WORK_SESSION ? null : snap.sessionId;';
  const focusAfter = 'const sessionId = snap.sessionId === null || snap.sessionId === EXTERNAL_WORK_SESSION || snap.sessionId === "codex-pet-qq" ? null : snap.sessionId;';
  if (['0.4.1','0.4.3','0.4.5','0.4.6','0.4.7','0.4.8','0.4.9'].includes(version) || source.includes(focusBefore) || source.includes(focusAfter)) {
    const beforeCount = source.split(focusBefore).length - 1, afterCount = source.split(focusAfter).length - 1;
    if (beforeCount === 1 && afterCount === 0) source = source.replace(focusBefore, focusAfter);
    else if (beforeCount !== 0 || afterCount !== 1) throw Error('harness-native-remote-state-anchor-mismatch');
  }
  const block = remoteStateBlock(), patched = ANCHOR + '\n' + block;
  if (source.includes(MARKER)) {
    // 仅迁移本项目完整旧块，不把陌生或半改过的补丁当成可升级对象。
    const legacy = patched.replace('ctx.effect(() => () => { codexPetQQDisposed = true; codexPetQQClear(); });', 'ctx.on("dispose", () => { codexPetQQDisposed = true; codexPetQQClear(); });');
    if (source.split(MARKER).length !== 2 || source.split(END).length !== 2) throw Error('harness-native-remote-state-anchor-mismatch');
    if (source.split(legacy).length === 2) source = source.replace(legacy, patched);
    if (source.split(patched).length !== 2) throw Error('harness-native-remote-state-anchor-mismatch');
    return source;
  }
  if (source.split(ANCHOR).length !== 2 || source.includes(END)) throw Error('harness-native-remote-state-anchor-mismatch');
  return source.replace(ANCHOR, patched);
}

/** 只原子替换选中profile的固定依赖，断开pnpm硬链接，绝不改共享store或其它profile。 */
export function prepareHarnessRemoteState({profileDir}) {
  if (!isAbsolute(profileDir || '')) throw Error('absolute-harness-profile-required');
  const selected = lstatSync(profileDir); if (!selected.isDirectory() || selected.isSymbolicLink()) throw Error('unsafe-harness-remote-state-profile');
  const profile = realpathSync(profileDir), require = createRequire(join(profile, 'package.json'));
  const pkg = realpathSync(dirname(require.resolve('dsh-pet/package.json')));
  if (!inside(profile, pkg)) throw Error('harness-dsh-pet-outside-selected-profile');
  const metaFile = join(pkg, 'package.json'), metaStat = lstatSync(metaFile);
  if (!metaStat.isFile() || metaStat.isSymbolicLink() || metaStat.size > 65536) throw Error('unsafe-harness-remote-state-package');
  const meta = JSON.parse(readFileSync(metaFile, 'utf8'));
  if (meta.name !== 'dsh-pet' || !['0.4.0', '0.4.1', '0.4.3', '0.4.5', '0.4.6', '0.4.7', '0.4.8','0.4.9'].includes(meta.version)) throw Error('harness-dsh-pet-0.4.0-or-0.4.1-or-0.4.3-or-0.4.5-or-0.4.6-or-0.4.7-or-0.4.8-or-0.4.9-required');
  const file = join(pkg, 'lib/index.js'), parent = realpathSync(dirname(file)), physical = realpathSync(file), beforeStat = lstatSync(file);
  if (!inside(pkg, parent) || !inside(profile, parent) || !inside(pkg, physical) || !inside(profile, physical)) throw Error('unsafe-harness-remote-state-file-outside-profile');
  if (!beforeStat.isFile() || beforeStat.isSymbolicLink() || beforeStat.size > 8 * 1024 * 1024) throw Error('unsafe-harness-remote-state-file');
  const before = readFileSync(file, 'utf8'), after = patchHarnessRemoteState(before, {version: meta.version});
  if (before === after) return {status: 'current', version: meta.version, files: []};
  const current = lstatSync(file);
  if (!current.isFile() || current.isSymbolicLink() || current.ino !== beforeStat.ino || current.dev !== beforeStat.dev || current.size !== beforeStat.size || current.mtimeMs !== beforeStat.mtimeMs || realpathSync(file) !== physical || realpathSync(dirname(file)) !== parent || readFileSync(file, 'utf8') !== before) throw Error('harness-upstream-file-changed');
  const temporary = join(parent, basename(file) + '.qq-state-' + randomUUID());
  try {writeFileSync(temporary, after, {flag: 'wx', mode: beforeStat.mode}); renameSync(temporary, file);} finally {if (existsSync(temporary)) unlinkSync(temporary);}
  return {status: 'updated', version: meta.version, files: ['lib/index.js']};
}

// 用已验证的文件句柄读取小型元数据，拒绝软/硬链接；不遍历任何账户和会话目录。
function readSmallJSON(file, maximum = 2048) {
  let descriptor;
  try {
    const before = lstatSync(file);
    if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1 || before.size < 2 || before.size > maximum) return null;
    descriptor = openSync(file, 'r'); const opened = fstatSync(descriptor);
    if (opened.ino !== before.ino || opened.dev !== before.dev || opened.size !== before.size || opened.nlink !== 1) return null;
    const text = readFileSync(descriptor, 'utf8'), after = fstatSync(descriptor), current = lstatSync(file);
    if (after.size !== opened.size || after.mtimeMs !== opened.mtimeMs || after.nlink !== 1 || current.isSymbolicLink() || current.ino !== opened.ino || current.dev !== opened.dev || current.size !== opened.size || current.mtimeMs !== opened.mtimeMs) return null;
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {return null;} finally {if (descriptor !== undefined) closeSync(descriptor);}
}
function activityFile(sourceRoot) {
  try {
    if (!isAbsolute(sourceRoot || '')) return null;
    const source = realpathSync(sourceRoot), sourceStat = lstatSync(source), expected = dirname(source);
    if (!sourceStat.isDirectory() || sourceStat.isSymbolicLink() || basename(expected).toLowerCase() !== 'data') return null;
    const bridge = readSmallJSON(join(source, 'bridge.json'));
    if (!bridge || typeof bridge !== 'object' || Array.isArray(bridge) || Object.keys(bridge).length !== 2 || bridge.schemaVersion !== 1 || !isAbsolute(bridge.dataRoot || '')) return null;
    const dataRoot = realpathSync(bridge.dataRoot); if (!same(dataRoot, expected) || !lstatSync(dataRoot).isDirectory()) return null;
    return join(dataRoot, 'qq-activity.json');
  } catch {return null;}
}

/** 原生种类文案自带中英；这里仅传标准状态，不把独立宿主、账号或消息带进Harness。 */
export function installHarnessRemoteState(ctx, {sourceRoot, locale, now = Date.now, timers = globalThis} = {}) {
  if (typeof now !== 'function' || typeof timers?.setInterval !== 'function' || typeof timers?.clearInterval !== 'function') throw Error('invalid-harness-remote-state-options');
  let disposed = false, stopPoll = () => {}, injection;
  const dispose = () => {if (disposed) return; disposed = true; stopPoll(); injection?.dispose?.();};
  if (!activityFile(sourceRoot)) return {status: 'unavailable', dispose};
  injection = ctx.inject(['codexPetQQState'], child => {
    if (disposed) return;
    stopPoll(); const service = child.get?.('codexPetQQState') ?? child.codexPetQQState;
    if (!service || typeof service.update !== 'function') return;
    let stopped = false, timer;
    const poll = () => {if (stopped || disposed) return; const file = activityFile(sourceRoot); const view = file ? normalizeRemoteQQView(readSmallJSON(file), now()) : null; service.update(view);};
    const stop = () => {if (stopped) return; stopped = true; if (timer !== undefined) timers.clearInterval(timer); service.update(null);};
    stopPoll = stop; poll(); timer = timers.setInterval(poll, 1500); timer?.unref?.();
    return stop;
  });
  // Cordis 不发通用 dispose 事件，清理必须属于插件的 effect。
  ctx.effect(() => dispose);
  return {status: 'installed', dispose};
}
