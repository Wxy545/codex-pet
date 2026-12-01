import {createHash} from 'node:crypto';

const ERROR = 'harness-chat-layout-049-anchor-mismatch';
const count = (source, text) => source.split(text).length - 1;
const fail = () => { throw Error(ERROR); };
const HEADER = `// codex-pet-chat-layout-049
const CHAT_DISPLAY_LOCALE = "auto";
const CHAT_MESSAGE_LIMIT = 2000;
const CHAT_INPUT_MIN_H = 38;
function chatText(zh, en) {
\tconst locale = CHAT_DISPLAY_LOCALE !== "auto" ? CHAT_DISPLAY_LOCALE : globalThis.CodexLocale?.getLocale?.() || document.documentElement.lang || (typeof navigator === "object" ? navigator.language : "en");
\treturn /^zh(?:[-_]|$)/i.test(locale) ? zh : en;
}
function isChatMessageTooLong(text) {
\treturn text.trim().length > CHAT_MESSAGE_LIMIT;
}
function chatDialogBounds(clamp, width, height) {
\tlet bounds = { x: 0, y: 0, w: width, h: height };
\tif (clamp && [clamp.x, clamp.y, clamp.w, clamp.h].every(Number.isFinite)) {
\t\tconst x = Math.max(0, clamp.x), y = Math.max(0, clamp.y);
\t\tconst w = Math.min(width, clamp.x + clamp.w) - x;
\t\tconst h = Math.min(height, clamp.y + clamp.h) - y;
\t\tif (w > 0 && h > 0) bounds = { x, y, w, h };
\t}
\tconst pad = Math.min(4, bounds.w / 4, bounds.h / 4);
\treturn { x: bounds.x + pad, y: bounds.y + pad, w: bounds.w - 2 * pad, h: bounds.h - 2 * pad };
}
function chatDialogPosition(bounds, anchor, width, height) {
\treturn {
\t\tx: Math.max(bounds.x, Math.min(anchor.x, bounds.x + bounds.w - width)),
\t\ty: Math.max(bounds.y, Math.min(anchor.y, bounds.y + bounds.h - height))
\t};
}
// codex-pet-chat-layout-049-end
`;
const LOCALES = ['auto', 'zh-CN', 'en'];
const headerFor = locale => HEADER.replace('const CHAT_DISPLAY_LOCALE = "auto";', 'const CHAT_DISPLAY_LOCALE = ' + JSON.stringify(locale) + ';');

// 每个局部替换先还原，再核对整段官方摘要；未知内容不能靠几个相同锚点蒙混通过。
function prepareScope(source, spec) {
  if (count(source, spec.start) !== 1) fail();
  const begin = source.indexOf(spec.start);
  const endAt = source.indexOf(spec.end, begin + spec.start.length);
  if (endAt < 0) fail();
  const current = source.slice(begin, endAt + spec.end.length);
  let native = current;
  const modes = new Set();
  for (const [before, after] of spec.changes) {
    const nAfter = count(native, after);
    const nBefore = count(native.replace(after, ''), before);
    if (nAfter === 1 && nBefore === 0) {
      modes.add(true);
      native = native.replace(after, () => before);
    } else if (nAfter === 0 && count(native, before) === 1) modes.add(false);
    else fail();
  }
  if (modes.size !== 1 || createHash('sha256').update(native).digest('hex') !== spec.hash) fail();
  const patched = spec.changes.reduce((text, [before, after]) => text.replace(before, () => after), native);
  return {current, patched, mode: modes.has(true)};
}

const CSS_CHANGES = [
  ['"user-select:none}"', '"box-sizing:border-box;user-select:none;display:flex;flex-direction:column;overflow:auto;overscroll-behavior:contain}"'],
  ['\t".dsh-pet-chat *{box-sizing:border-box}",', `\t".dsh-pet-chat *{box-sizing:border-box}",
\t".dsh-pet-chat,.dsh-pet-chat-input{scrollbar-width:thin;scrollbar-color:rgba(0,0,0,.22) transparent}",
\t".dsh-pet-chat::-webkit-scrollbar,.dsh-pet-chat-input::-webkit-scrollbar{width:8px;height:8px}",
\t".dsh-pet-chat::-webkit-scrollbar-track,.dsh-pet-chat-input::-webkit-scrollbar-track{background:transparent}",
\t".dsh-pet-chat::-webkit-scrollbar-thumb,.dsh-pet-chat-input::-webkit-scrollbar-thumb{background:rgba(0,0,0,.16);border-radius:4px;",
\t"border:2px solid transparent;background-clip:content-box}",
\t".dsh-pet-chat::-webkit-scrollbar-thumb:hover,.dsh-pet-chat-input::-webkit-scrollbar-thumb:hover{background:rgba(43,99,255,.4);",
\t"border:2px solid transparent;background-clip:content-box}",
\t".dsh-pet-chat::-webkit-scrollbar-corner,.dsh-pet-chat-input::-webkit-scrollbar-corner{background:transparent}",`],
  ['\t"resize:none;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere}",', `\t"resize:none;flex:0 1 auto;min-height:38px;max-height:220px;overflow-x:hidden;overflow-y:auto;",
\t"user-select:text;white-space:pre-wrap;overflow-wrap:anywhere}",
\t".dsh-pet-chat-actions,.dsh-pet-chat-limit,.dsh-pet-chat-hint,.dsh-pet-chat-err{flex-shrink:0}",`],
  ['".dsh-pet-chat-err{color:#d94f3d;', '".dsh-pet-chat-err,.dsh-pet-chat-limit{color:#d94f3d;'],
];
const RESIZE_CHANGES = [
  ['function enableAutoResize(input, root) {', 'function enableAutoResize(input, root, updateLimit) {'],
  ['const resize = () => {', 'const resize = (editing = false) => {'],
  ['\t\tinput.style.height = "auto";', '\t\tconst scrollTop = input.scrollTop;\n\t\tinput.style.height = "auto";'],
  ['\t\tinput.style.height = Math.max(input.scrollHeight, 22) + "px";', `\t\tinput.style.height = Math.max(input.scrollHeight, CHAT_INPUT_MIN_H) + "px";
\t\tupdateLimit();
\t\t// 末尾编辑跟随光标；重排时保留用户正在阅读的位置。
\t\tinput.scrollTop = editing && input.selectionStart === input.value.length ? input.scrollHeight : scrollTop;`],
  ['input.addEventListener("input", resize);', 'input.addEventListener("input", () => resize(true));'],
];
const DOM_CHANGES = [
  ['\tinput.maxLength = 2e3;', '\tinput.setAttribute("aria-label", chatText("桌宠对话消息", "Pet chat message"));\n\tinput.title = chatText("回车发送 · Shift + 回车换行", "Enter to send · Shift + Enter for a new line");'],
  ['\tinput.rows = 1;', `\tinput.rows = 1;
\tconst limit = document.createElement("div");
\tlimit.className = "dsh-pet-chat-limit";
\tlimit.setAttribute("role", "status");
\tconst validateLength = () => {
\t\tconst tooLong = isChatMessageTooLong(input.value);
\t\tconst warning = tooLong ? chatText("超过 " + CHAT_MESSAGE_LIMIT + " 字。原文已保留，请删减或分段发送。", "Over " + CHAT_MESSAGE_LIMIT + " characters. Your draft is saved; shorten it or send it in parts.") : "";
\t\tif (limit.textContent !== warning) limit.textContent = warning;
\t\tlimit.hidden = !tooLong;
\t\tif (tooLong) input.setAttribute("aria-invalid", "true");
\t\telse input.removeAttribute("aria-invalid");
\t\treturn !tooLong;
\t};`],
  ['root.append(input, actions, hint, err);', 'root.append(input, limit, actions, hint, err);'],
  ['enableAutoResize(input, root);', 'enableAutoResize(input, root, validateLength);'],
  ['\t\tresizeInput,\n\t\tclearAttach,', '\t\tresizeInput,\n\t\tvalidateLength,\n\t\tclearAttach,'],
];
const SEND_CHANGES = [
  ['\t\tif (!text) return;', '\t\tif (!text || !binding.validateLength()) return;\n\t\tbinding.err.style.display = "none";'],
];

function mountSpec(browser) {
  const clamp = browser ? 'clamp$1' : 'clamp';
  return {
    start: 'function mountChatDialog(', end: '\n}',
    hash: browser ? 'ef1af4dd07cc378a8a9b5946c7bf25764c352d439fd6002999f2ae8887a28a51' : '0566d2bdfb2ce22b6e0231b7a050352eebf3abec43bfc649bddfdc19264a3033',
    changes: [
      ['surface: surface$1, x, y, onSent', 'surface: surface$1, x = 4, y = 4, onSent'],
      [`\tconst c = ${clamp} && Number.isFinite(${clamp}.x + ${clamp}.y + ${clamp}.w + ${clamp}.h) ? ${clamp} : {
\t\tx: 0,
\t\ty: 0,
\t\tw: window.innerWidth,
\t\th: window.innerHeight
\t};
`, '\t// 边界随窗口和工作区变化重算，不能保存打开瞬间的矩形。\n'],
      [`\t/** 以 (x,y) 落点，超出 clamp 矩形夹回。 */
\tconst place = () => {
\t\tconst r = root.getBoundingClientRect();
\t\troot.style.left = Math.max(c.x + 4, Math.min(x, c.x + c.w - r.width - 4)) + "px";
\t\troot.style.top = Math.max(c.y + 4, Math.min(y, c.y + c.h - r.height - 4)) + "px";
\t};`, `\tlet bounds;
\tconst place = () => {
\t\tconst anchor = opts.getAnchor?.() ?? { x, y };
\t\tconst { width, height } = root.getBoundingClientRect();
\t\tconst pos = chatDialogPosition(bounds, anchor, width, height);
\t\troot.style.left = pos.x + "px";
\t\troot.style.top = pos.y + "px";
\t\topts.onPlace?.();
\t};
\tconst refreshLayout = () => {
\t\tbounds = chatDialogBounds(typeof ${clamp} === "function" ? ${clamp}() : ${clamp}, window.innerWidth, window.innerHeight);
\t\tconst maxWidth = "min(80vw, " + bounds.w + "px)";
\t\tif (root.style.maxWidth !== maxWidth || root.style.maxHeight !== bounds.h + "px") {
\t\t\troot.style.maxWidth = maxWidth;
\t\t\troot.style.maxHeight = bounds.h + "px";
\t\t\tdom.resizeInput();
\t\t}
\t\tplace();
\t};
\t// 换行、附图和提示改变尺寸后，先由 CSS 限高，再重摆。
\tconst observer = new ResizeObserver(place);`],
      ['\t\tclosed = true;\n\t\tunbindDismiss();', '\t\tclosed = true;\n\t\tobserver.disconnect();\n\t\twindow.removeEventListener("resize", refreshLayout);\n\t\tunbindDismiss();'],
      ['\t\tisEncoding: () => dom.isEncoding(),', '\t\tisEncoding: () => dom.isEncoding(),\n\t\tvalidateLength: dom.validateLength,'],
      ['\tdom.resizeInput();\n\tplace();', '\trefreshLayout();\n\tobserver.observe(root);\n\twindow.addEventListener("resize", refreshLayout);'],
      ['\t\tel: root,\n\t\tclose,', '\t\tel: root,\n\t\tclose,\n\t\trefreshLayout,'],
    ],
  };
}

function bundleSpecs(browser) {
  return [
    {start: 'const CHAT_CSS = [', end: '].join("");', hash: 'ae273fc925360f2548dd471cf646be982b2048b45fe21af99264b89738dfdbb3', changes: CSS_CHANGES},
    {start: 'function enableAutoResize(', end: '\n}', hash: '233e87c53a1769fb8e156a99b8417e6912bac6c14f5e44332b5ed8c3a93e4473', changes: RESIZE_CHANGES},
    {start: 'function createChatDom(', end: '\n}', hash: '79d736e21a21685f5ccf388b208d4b5f7f902d3d26567653023417d21e7d141d', changes: DOM_CHANGES},
    {start: 'function bindSend(', end: '\n}', hash: '6c6cb78084f1e2027d469f8134674e64e287fcd3ef2739869651e6c647de95fe', changes: SEND_CHANGES},
    mountSpec(browser),
  ];
}

function prepareBundle(input, browser, {locale} = {}) {
  if (typeof input !== 'string') fail();
  if (locale !== undefined && !LOCALES.includes(locale)) fail();
  let source = input.replaceAll('\r\n', '\n');
  const present = LOCALES.filter(value => count(source, headerFor(value)) === 1);
  if (present.length > 1) fail();
  const hasHeader = present.length === 1;
  if (hasHeader) source = source.replace(headerFor(present[0]), '');
  for (const unexpected of ['codex-pet-chat-layout-049', 'const CHAT_DISPLAY_LOCALE =', 'const CHAT_MESSAGE_LIMIT =', 'const CHAT_INPUT_MIN_H =', 'function chatText(', 'function isChatMessageTooLong(', 'function chatDialogBounds(', 'function chatDialogPosition(']) {
    if (source.includes(unexpected)) fail();
  }
  const plans = bundleSpecs(browser).map(spec => prepareScope(source, spec));
  if (plans.some(plan => plan.mode !== hasHeader)) fail();
  for (const plan of plans) source = source.replace(plan.current, () => plan.patched);
  // 已检测语言由原生入口传入；离线重验缺参数时保留已有选择，首次则在使用时读系统语言。
  source = source.replace('const CHAT_CSS = [', () => headerFor(locale ?? present[0] ?? 'auto') + 'const CHAT_CSS = [');
  return {source, mode: hasHeader};
}

const SPRITE_SPEC = {
  start: '  sendBounds(px, py) {', end: '\n  }',
  hash: 'f8a5bfbed5b8a352c17d26ba13c97a974ec2f1f3d9aa6cc7f60b7df3cb311988',
  changes: [['    this.reportWindow(fit);', '    this.reportWindow(fit);\n    this.chatMount?.refreshLayout();']],
};
const MENU_SPEC = {
  start: '  showChatFromMenu(image, encoded) {', end: '\n  },',
  hash: '50c3c2bdd8674b55b0a001dbd6c4c7fdd4d3a0af8a7c150ea1636e84cd2f65a0',
  changes: [
    [`      x: Math.max(4, this.hit.getBoundingClientRect().right + 6),
      y: Math.max(4, this.hit.getBoundingClientRect().top + 6),`, `      getAnchor: () => {
        const hit = this.hit.getBoundingClientRect();
        return { x: Math.max(4, hit.right + 6), y: Math.max(4, hit.top + 6) };
      },`],
    ['      clamp: this.visibleClampRect(),', '      clamp: () => this.visibleClampRect(),\n      onPlace: () => this.syncInputRegions(),'],
  ],
};

/** 仅固定 0.4.9：保留超限草稿，不提高原生后端发送限额或改变 IME 门控。 */
export function patchChatClient049(input, options) {
  return prepareBundle(input, true, options).source;
}

/** 桌面三个文件先整组核验；动态锚点、工作区与输入区域一起更新。 */
export function patchChatHelper049(files, options) {
  const shared = prepareBundle(files?.['shared-core.js'], false, options);
  const plans = [['sprite.js', SPRITE_SPEC], ['sprite/menu.js', MENU_SPEC]].map(([name, spec]) => {
    if (typeof files?.[name] !== 'string') fail();
    const source = files[name].replaceAll('\r\n', '\n');
    return {name, source, ...prepareScope(source, spec)};
  });
  if (plans.some(plan => plan.mode !== shared.mode)) fail();
  const output = {...files, 'shared-core.js': shared.source};
  for (const plan of plans) output[plan.name] = plan.source.replace(plan.current, () => plan.patched);
  return output;
}
