import {createHash} from 'node:crypto';

const ERROR = 'harness-reveal-049-anchor-mismatch';
const count = (source, value) => source.split(value).length - 1;
const fail = () => { throw Error(ERROR); };
const MARK = '/* codex-pet-harness-reveal-049 */';
const END = '/* /codex-pet-harness-reveal-049 */';

// 以下函数只被序列化进原生 Harness；不导入私有认证模块，也不连接独立宿主。
function codexPetRevealDesktop049() {
  if (!process.versions.electron) return Promise.resolve({revealed:false});
  const env = {...process.env};
  for (const key of Object.keys(env)) if (key.toUpperCase() === 'ELECTRON_RUN_AS_NODE') delete env[key];
  let command;
  if (process.platform === 'win32') {
    const root = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
    // 不靠 PATH 找 explorer，异常的相对目录不能变成可执行入口。
    if (!/^[a-z]:[\\/]/i.test(root) || /[\0\r\n]/.test(root)) return Promise.resolve({revealed:false});
    command = root.replace(/[\\/]+$/, '') + '\\explorer.exe';
  } else command = process.platform === 'darwin' ? 'open' : 'xdg-open';
  return new Promise(resolve => {
    let child, timer, settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      child?.off?.('spawn', onSpawn);
      child?.off?.('error', onError);
      child?.off?.('close', onClose);
    };
    const finish = revealed => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child?.off?.('spawn', onSpawn);
      resolve({revealed});
    };
    const onError = () => { finish(false); cleanup(); };
    const onClose = () => { finish(false); cleanup(); };
    const onSpawn = () => {
      try { child.unref(); } catch { onError(); return; }
      // spawn 只证明协议转交已发起；窗口是否真正前置仍由桌面验收确认。
      finish(true);
    };
    try {
      child = spawn(command, ['dsh://open'], {stdio:'ignore', windowsHide:true, detached:true, env});
      child.once('error', onError);
      child.once('close', onClose);
      child.once('spawn', onSpawn);
      timer = setTimeout(() => {
        if (settled) return;
        finish(false);
        // 只停止本次尚未交付 spawn 的 opener；保留 error 监听到 close，避免 kill 失败冒泡。
        try { if (typeof child.pid === 'number') child.kill(); } catch {}
        try { child.unref(); } catch {}
      }, 3000);
      timer.unref?.();
    } catch { onError(); }
  });
}

async function codexPetHandleReveal049(ctx, req, res) {
  // 只在真实 HTTP 入口处理原样路径；编码路径、查询串和管道不能取得唤起能力。
  if (req.url !== ROUTE_SEGMENT + '/reveal') return false;
  const reply = (status, body) => {
    if (!res.destroyed && !res.writableEnded) sendJson(res, status, body, {'cache-control':'no-store'});
  };
  if (req.method !== 'POST') { reply(405, {revealed:false}); return true; }
  let rejected = 403;
  try {
    const connection = ctx.connection;
    if (connection && typeof connection.requestRejection === 'function') {
      const verdict = connection.requestRejection(req);
      // 公开接口是同步的；缺接口、Promise、异常和未知返回值均不能按认证成功处理。
      if (verdict === undefined) rejected = undefined;
      else if (verdict === 401) rejected = 401;
      else if (verdict && typeof verdict.then === 'function') Promise.resolve(verdict).catch(() => {});
    }
  } catch {}
  if (rejected !== undefined) { reply(rejected, {revealed:false}); return true; }
  const length = req.headers?.['content-length'];
  if (req.headers?.['transfer-encoding'] !== undefined || length !== undefined && length !== '0') {
    reply(400, {revealed:false});
    return true;
  }
  reply(200, await codexPetRevealDesktop049());
  return true;
}

function codexPetRevealSucceeded049(status, body) {
  return status >= 200 && status < 300 && typeof body === 'object' && body !== null && body.revealed === true;
}

function codexPetRevealFrame049() {
  const frame = document.createElement('iframe');
  frame.style.display = 'none';
  frame.src = 'dsh://open';
  document.body.append(frame);
  setTimeout(() => frame.remove(), 1000);
}

const HTTP_ORIGINAL = `function registerHttpRoute(ctx, handlePetRoute) {
\tctx.effect(() => ctx.webServer.register({
\t\tkind: "prefix",
\t\tpath: ROUTE_SEGMENT,
\t\thandler: async (req, res) => {
\t\t\tconst abort = new AbortController();
\t\t\tconst onClose = () => abort.abort();
\t\t\tres.on("close", onClose);
\t\t\ttry {
\t\t\t\tconst readsBody = req.method === "PUT" || req.method === "POST" || req.method === "PATCH";
\t\t\t\tconst body = readsBody ? await readBody(req) : void 0;
\t\t\t\tconst result = await handlePetRoute(req.url ?? "/", req.method ?? "GET", body, abort.signal);
\t\t\t\tres.off("close", onClose);
\t\t\t\tif (result.kind === "json") sendJson(res, result.status, result.obj, result.headers);
\t\t\t\telse if (result.kind === "text") sendText(res, result.status, result.body);
\t\t\t\telse if (result.kind === "none") {} else sendFile(req, res, result.file, result.contentType);
\t\t\t} catch (e) {
\t\t\t\tres.off("close", onClose);
\t\t\t\tif (!res.destroyed && !res.writableEnded) {
\t\t\t\t\tconst code = e.code;
\t\t\t\t\tif (code === "body-too-large") sendJson(res, 413, failureBody("payload-too-large", "request body too large"));
\t\t\t\t\telse if (code !== "client-aborted") {
\t\t\t\t\t\tctx.logger?.warn?.(\x60[dsh-pet] route failed: \x24{e instanceof Error ? e.message : String(e)}\x60);
\t\t\t\t\t\tsendJson(res, 500, failureBody("internal-error", "dsh-pet: internal error"));
\t\t\t\t\t}
\t\t\t\t}
\t\t\t}
\t\t}
\t}), \x60dsh-pet: \x24{ROUTE_SEGMENT} asset route\x60);
}`;
const HTTP_PATCHED = HTTP_ORIGINAL.replace('\t\thandler: async (req, res) => {', '\t\thandler: async (req, res) => {\n\t\t\tif (await codexPetHandleReveal049(ctx, req, res)) return;');
const CLIENT_ORIGINAL = `function jumpToSession(sessionId) {
\tif (sessionId !== void 0) try {
\t\tsessionNavigator?.openSession(sessionId);
\t} catch {}
\twindow.focus();
\tif (!/electron/i.test(navigator.userAgent)) return;
\tconst frame = document.createElement("iframe");
\tframe.style.display = "none";
\tframe.src = "dsh://open";
\tdocument.body.append(frame);
\tsetTimeout(() => frame.remove(), 1e3);
}`;
const CLIENT_PATCHED = `function jumpToSession(sessionId) {
\tif (sessionId !== void 0) try {
\t\tsessionNavigator?.openSession(sessionId);
\t} catch {}
\twindow.focus();
\tif (!/electron/i.test(navigator.userAgent)) return;
\tvoid fetch(ROUTE_PATH + "/reveal", {method:"POST", credentials:"same-origin", signal:AbortSignal.timeout(4000)}).then(async response => {
\t\tconst body = await response.json().catch(() => undefined);
\t\tif (!codexPetRevealSucceeded049(response.status, body)) codexPetRevealFrame049();
\t}).catch(() => codexPetRevealFrame049());
}`;

const functionSource = fn => fn.toString().replaceAll('\r\n', '\n');
const HOST_HEADER = MARK + '\n' + functionSource(codexPetRevealDesktop049) + '\n' + functionSource(codexPetHandleReveal049) + '\n' + END + '\n';
const CLIENT_HEADER = MARK + '\n' + functionSource(codexPetRevealSucceeded049) + '\n' + functionSource(codexPetRevealFrame049) + '\n' + END + '\n';
const HOST = {start:'function registerHttpRoute(', original:HTTP_ORIGINAL, patched:HTTP_PATCHED, header:HOST_HEADER, hash:'d3801d62f5e64b464fe77b9095a0f2e9bf2e5b784a22bd931c345b46763f5b2c'};
const CLIENT = {start:'function jumpToSession(', original:CLIENT_ORIGINAL, patched:CLIENT_PATCHED, header:CLIENT_HEADER, hash:'0f96b976d6ba3455a289ca9f9b8c2ab6297e366d9e8eb7591d1a705bded2d1d9'};

function plan(input, spec) {
  if (typeof input !== 'string') fail();
  let source = input.replaceAll('\r\n', '\n');
  const hasHeader = count(source, spec.header) === 1;
  if (hasHeader) source = source.replace(spec.header, '');
  if (source.includes(MARK) || source.includes(END)) fail();
  if (count(source, spec.start) !== 1) fail();
  const begin = source.indexOf(spec.start), end = source.indexOf('\n}', begin + spec.start.length);
  if (end < 0) fail();
  const scope = source.slice(begin, end + 2);
  const mode = scope === spec.patched;
  if (mode !== hasHeader) fail();
  const native = mode ? spec.original : scope;
  if (native !== spec.original || createHash('sha256').update(native).digest('hex') !== spec.hash) fail();
  const residue = source.replace(scope, '');
  if (residue.includes('codexPetReveal') || residue.includes('codexPetHandleReveal049')) fail();
  if (spec === HOST && count(source, 'import { spawn } from "node:child_process";') !== 1) fail();
  return {
    state:mode ? 'patched' : 'native',
    native:source.replace(scope, () => spec.original),
    patched:source.replace(scope, () => spec.header + spec.patched),
  };
}

/** 独立单文件计划只供完整 pair 已预检后的安装流程使用。 */
export function patchHarnessRevealHost049(input) { return plan(input, HOST).patched; }
export function patchHarnessRevealClient049(input) { return plan(input, CLIENT).patched; }
export function normalizeHarnessRevealHost049(input) { return plan(input, HOST).native; }
export function normalizeHarnessRevealClient049(input) { return plan(input, CLIENT).native; }

function pairPlans({host, client} = {}) {
  const h = plan(host, HOST), c = plan(client, CLIENT);
  if (h.state !== c.state) fail();
  return {h, c};
}
/** 两个文件必须同为原件或完整已补组；管道入口与独立宿主不接入。 */
export function inspectHarnessReveal049(input) { return {state:pairPlans(input).h.state}; }
export function patchHarnessReveal049(input) { const {h,c} = pairPlans(input); return {host:h.patched,client:c.patched}; }
export function normalizeHarnessReveal049(input) { const {h,c} = pairPlans(input); return {host:h.native,client:c.native}; }
