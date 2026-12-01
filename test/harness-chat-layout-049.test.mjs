import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readUpstream, upstreamVersion} from './support/harness-upstream.mjs';
import {patchChatClient049, patchChatHelper049} from '../harness/chat-layout-fix.mjs';
import {patchModularClient049, patchModularHelper049} from '../harness/modular-runtime-fix.mjs';

const only049 = {skip: upstreamVersion !== '0.4.9'};
const headerStart = '// codex-pet-chat-layout-049\n';
const headerEnd = '// codex-pet-chat-layout-049-end\n';
const nativeClient = readUpstream('lib/client.js');
const helperNames = [
  'constants.js', 'index.html', 'sprite.js', 'sprite/bubble.js', 'sprite/input.js', 'sprite/window-fit.js',
  'sprite/playback.js', 'main/windows.js', 'main/ipc.js', 'main/displays.js', 'main/dpi.js', 'pointer-target.js',
  'preload.js', 'sprite/init.js', 'sprite/motion.js', 'sprite/menu.js', 'events.js', 'shared-core.js', 'renderer.js',
];
const nativeHelpers = () => Object.fromEntries(helperNames.map(name =>
  [name, readUpstream('runtime/electron-helper/' + name)]));

function replaceExactly(source, before, after) {
  assert.equal(source.split(before).length, 2, '测试夹具替换必须唯一命中');
  return source.replace(before, () => after);
}

function sourceScope(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker), stop = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(start >= 0 && stop > start, '真实范围必须完整：' + startMarker);
  assert.equal(source.indexOf(startMarker, start + startMarker.length), -1, '真实范围必须唯一');
  return source.slice(start, stop + endMarker.length);
}

function actualFunction(source, name) {
  return sourceScope(source, 'function ' + name + '(', '\n}');
}

function region(source, name) {
  return sourceScope(source, '//#region src/shared/chat/' + name + '.ts', '//#endregion');
}

function header(source) {
  return sourceScope(source, headerStart, headerEnd);
}

function patchedSurfaces(options) {
  const helpers = patchChatHelper049(nativeHelpers(), options);
  return [['web', patchChatClient049(nativeClient, options)], ['desktop', helpers['shared-core.js']]];
}

// 只模拟事件与DOM生命周期；CSS真实几何和原生可信输入由单独Electron验收负责。
function target() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener(name, fn) {
      const set = listeners.get(name) ?? new Set();
      set.add(fn); listeners.set(name, set);
    },
    removeEventListener(name, fn) {listeners.get(name)?.delete(fn);},
    count(name) {return listeners.get(name)?.size ?? 0;},
    emit(name, values = {}) {
      const e = {type: name, target: this, defaultPrevented: false,
        preventDefault() {this.defaultPrevented = true;}, ...values};
      for (const fn of [...listeners.get(name) ?? []]) fn(e);
      return e;
    },
  };
}

function domFixture(source, {locale = 'zh-CN', width = 400, height = 260, send} = {}) {
  let now = 1000, serial = 0;
  const all = [], observers = [], timers = new Map(), sends = [];
  const metrics = {heardDisposed: 0, focused: 0};
  function element(tag) {
    const node = Object.assign(target(), {
      tagName: tag.toUpperCase(), style: {}, dataset: {}, children: [], parentNode: null,
      attributes: new Map(), className: '', textContent: '', value: '', disabled: false,
      maxLength: -1, hidden: false, scrollTop: 0, scrollHeight: 38, selectionStart: 0,
      _rect: {width: 160, height: 80},
      append(...children) {for (const child of children) this.appendChild(child);},
      appendChild(child) {this.children.push(child); child.parentNode = this; return child;},
      remove() {
        if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(child => child !== this);
        this.parentNode = null;
      },
      contains(other) {return this === other || this.children.some(child => child.contains?.(other));},
      setAttribute(name, value) {this.attributes.set(name, String(value));},
      removeAttribute(name) {this.attributes.delete(name);},
      getAttribute(name) {return this.attributes.get(name) ?? null;},
      focus() {metrics.focused++;},
      click() {this.emit('click');},
      getBoundingClientRect() {
        const left = Number.parseFloat(this.style.left) || 0, top = Number.parseFloat(this.style.top) || 0;
        return {left, top, ...this._rect, right: left + this._rect.width, bottom: top + this._rect.height};
      },
      getContext(kind) {
        assert.equal(kind, '2d');
        return {font: '', measureText: text => ({width: text.length * 7})};
      },
      edit(value, {atEnd = true} = {}) {
        // 浏览器maxlength按UTF-16限制用户输入；模拟其限制，以免程序赋值绕过旧缺陷。
        this.value = this.maxLength >= 0 ? value.slice(0, this.maxLength) : value;
        this.selectionStart = atEnd ? this.value.length : 0;
        this.emit('input');
      },
    });
    Object.defineProperty(node, 'isConnected', {get() {return this._connected === true || this.parentNode?.isConnected === true;}});
    all.push(node);
    return node;
  }
  const document = Object.assign(target(), {
    createElement: element,
    head: element('head'), body: element('body'), documentElement: {lang: locale},
  });
  document.body._connected = true;
  document.head._connected = true;
  const window = Object.assign(target(), {
    innerWidth: width, innerHeight: height,
    setTimeout(fn) {const id = ++serial; timers.set(id, fn); return id;},
    clearTimeout(id) {timers.delete(id);},
    __dshPetDebug: {},
  });
  class ResizeObserver {
    constructor(callback) {this.callback = callback; this.nodes = new Set(); this.disconnected = false; observers.push(this);}
    observe(node) {this.nodes.add(node);}
    disconnect() {this.nodes.clear(); this.disconnected = true;}
    trigger() {if (!this.disconnected) this.callback();}
  }
  const localeService = {getLocale: () => locale};
  window.CodexLocale = localeService;
  const scope = {
    window, document, navigator: {language: locale}, CodexLocale: localeService,
    ResizeObserver, performance: {now: () => now}, ROUTE_PATH: '/synthetic-native-pet',
    getComputedStyle: () => ({font: '14px synthetic'}),
    IMAGE_ACCEPT: 'image/png,image/jpeg,image/webp,image/gif',
    pictureIcon: () => element('svg'), cameraIcon: () => element('svg'), micIcon: () => element('svg'),
    firstImageFromClipboard: () => null,
    isImageFile: () => false,
    createHearControl: () => ({start() {}, stop() {}, isHearing: () => false,
      dispose() {metrics.heardDisposed++;}}),
    sendChat(url, text, attachment) {
      sends.push({url, text, attachment});
      return send ? send(url, text, attachment) : Promise.resolve({ok: false, reason: 'synthetic-no-network'});
    },
  };
  vm.createContext(scope);
  vm.runInContext([
    header(source), region(source, 'styles').replace(header(source), ''),
    region(source, 'dom'), region(source, 'enter'), region(source, 'dialog'),
    'globalThis.chatApi = {createChatDom, bindSend, mountChatDialog, chatDialogBounds, chatDialogPosition, isChatMessageTooLong};',
  ].join('\n'), scope);
  return {
    scope, document, window, observers, all, timers, sends, metrics, api: scope.chatApi,
    advance(ms) {now += ms;},
    node(className) {return all.find(node => node.className === className);},
    mount(options = {}) {return scope.chatApi.mountChatDialog({petId: 'synthetic-pet', surface: 'desktop', x: 30, y: 20, ...options});},
    key(input, values = {}) {return input.emit('keydown', {key: 'Enter', shiftKey: false, repeat: false, keyCode: 13, isComposing: false, ...values});},
  };
}

async function settleAsync() {for (let i = 0; i < 12; i++) await Promise.resolve();}
const plain = value => JSON.parse(JSON.stringify(value));

test('049网页和桌面对话按视口与工作区交集约束，贴边及极小空间没有负尺寸', only049, () => {
  for (const [surface, source] of patchedSurfaces()) {
    const f = domFixture(source), bounds = f.api.chatDialogBounds, position = f.api.chatDialogPosition;
    assert.deepEqual(plain(bounds({x: -80, y: 30, w: 400, h: 300}, 280, 210)), {x: 4, y: 34, w: 272, h: 172}, surface);
    assert.deepEqual(plain(bounds({x: 120, y: -20, w: 500, h: 120}, 350, 160)), {x: 124, y: 4, w: 222, h: 92}, surface);
    assert.deepEqual(plain(bounds(null, 280, 160)), {x: 4, y: 4, w: 272, h: 152});
    assert.deepEqual(plain(bounds({x: 1000, y: 0, w: 40, h: 40}, 280, 160)), {x: 4, y: 4, w: 272, h: 152});
    assert.deepEqual(plain(bounds({x: 0, y: 0, w: NaN, h: 40}, 280, 160)), {x: 4, y: 4, w: 272, h: 152});
    assert.deepEqual(plain(bounds(null, 8, 4)), {x: 1, y: 1, w: 6, h: 2});
    const box = {x: 32, y: 27, w: 260, h: 150};
    assert.deepEqual(plain(position(box, {x: 220, y: 150}, 60, 25)), {x: 220, y: 150});
    assert.deepEqual(plain(position(box, {x: 220, y: 150}, 240, 130)), {x: 52, y: 47});
    assert.deepEqual(plain(position(box, {x: -40, y: -20}, 240, 130)), {x: 32, y: 27});
  }
});

test('049真实createChatDom保留超过2000的草稿并提示，trim后UTF-16精确2000才可发送', only049, async () => {
  for (const [surface, source] of patchedSurfaces()) {
    const f = domFixture(source), mount = f.mount({surface});
    const input = f.node('dsh-pet-chat-input'), limit = f.node('dsh-pet-chat-limit');
    assert.equal(input.maxLength, -1, surface);
    assert.equal(input.getAttribute('aria-label'), '桌宠对话消息');
    assert.equal(limit.getAttribute('role'), 'status');
    const longDraft = '字'.repeat(2001);
    input.edit(longDraft);
    assert.equal(input.value, longDraft, surface);
    assert.equal(input.getAttribute('aria-invalid'), 'true');
    assert.equal(limit.hidden, false);
    assert.match(limit.textContent, /2000/);
    assert.equal(f.api.isChatMessageTooLong(input.value), true);
    f.key(input);
    await settleAsync();
    assert.equal(f.sends.length, 0, surface);
    assert.equal(input.disabled, false);
    assert.equal(input.value, longDraft, '拒发后仍保留原文');
    const allowed = '🐟'.repeat(1000);
    input.edit(' \n' + allowed + '\n ');
    assert.equal(f.api.isChatMessageTooLong(input.value), false);
    assert.equal(limit.hidden, true);
    assert.equal(input.getAttribute('aria-invalid'), null);
    f.key(input);
    assert.equal(f.sends.length, 1, surface);
    assert.equal(f.sends[0].text, allowed);
    assert.equal(f.sends[0].text.length, 2000);
    assert.match(f.sends[0].url, new RegExp('surface=' + surface + '$'));
    assert.equal(input.disabled, true, '发送中的旧并发保护保留');
    f.key(input);
    assert.equal(f.sends.length, 1);
    await settleAsync();
    assert.equal(input.disabled, false);
    assert.equal(input.value, ' \n' + allowed + '\n ');
    mount.close();
  }
});

test('049网页和helper新增长度提示、无障碍标签及回车说明按实际选择显示中英文', only049, () => {
  for (const locale of ['zh-CN', 'en']) {
    for (const [surface, source] of patchedSurfaces({locale})) {
      // 明确选择优先于运行环境的反向语言。
      const f = domFixture(source, {locale: locale === 'en' ? 'zh-CN' : 'en'});
      const dom = f.api.createChatDom();
      const limit = f.node('dsh-pet-chat-limit');
      dom.input.edit('字'.repeat(2001));
      assert.equal(dom.input.value.length, 2001, surface);
      assert.equal(dom.validateLength(), false);
      assert.equal(dom.input.getAttribute('aria-label'), locale === 'en' ? 'Pet chat message' : '桌宠对话消息');
      assert.equal(dom.input.title, locale === 'en' ? 'Enter to send · Shift + Enter for a new line' : '回车发送 · Shift + 回车换行');
      assert.equal(limit.textContent, locale === 'en'
        ? 'Over 2000 characters. Your draft is saved; shorten it or send it in parts.'
        : '超过 2000 字。原文已保留，请删减或分段发送。');
      dom.dispose(); dom.root.remove();
    }
  }
});

test('049auto语言在使用时检测，依次采用CodexLocale、文档语言和navigator', only049, () => {
  for (const [, source] of patchedSurfaces({locale: 'auto'})) {
    const f = domFixture(source, {locale: 'zh-CN'}), first = f.api.createChatDom();
    assert.equal(first.input.getAttribute('aria-label'), '桌宠对话消息');
    f.scope.CodexLocale.getLocale = () => 'en';
    first.input.edit('字'.repeat(2001));
    assert.match(f.node('dsh-pet-chat-limit').textContent, /^Over 2000/);
    const serviceLanguage = f.api.createChatDom();
    assert.equal(serviceLanguage.input.getAttribute('aria-label'), 'Pet chat message');
    delete f.scope.CodexLocale;
    f.document.documentElement.lang = 'en-US';
    const documentLanguage = f.api.createChatDom();
    assert.equal(documentLanguage.input.getAttribute('aria-label'), 'Pet chat message');
    f.document.documentElement.lang = '';
    f.scope.navigator.language = 'zh-Hans-CN';
    const navigatorLanguage = f.api.createChatDom();
    assert.equal(navigatorLanguage.input.getAttribute('aria-label'), '桌宠对话消息');
    for (const dom of [first, serviceLanguage, documentLanguage, navigatorLanguage]) {dom.dispose(); dom.root.remove();}
  }
});

test('049真实bindSend保留IME、229、repeat、Shift回车与组合输入结束80ms门', only049, async () => {
  for (const [, source] of patchedSurfaces()) {
    const f = domFixture(source), mount = f.mount(), input = f.node('dsh-pet-chat-input');
    input.edit('Synthetic accepted message');
    for (const values of [{isComposing: true}, {keyCode: 229}, {repeat: true}, {shiftKey: true}, {key: 'a'}]) {
      f.key(input, values);
      assert.equal(f.sends.length, 0);
    }
    input.emit('compositionstart');
    f.key(input);
    assert.equal(f.sends.length, 0);
    input.emit('compositionend');
    assert.equal(f.key(input).defaultPrevented, true);
    assert.equal(f.sends.length, 0);
    f.advance(79);
    f.key(input);
    assert.equal(f.sends.length, 0);
    f.advance(1);
    f.key(input);
    assert.equal(f.sends.length, 1);
    await settleAsync();
    mount.close();
  }
});

test('049输入重排至少38px，末尾编辑跟随光标，窗口重排保留阅读位置', only049, () => {
  for (const [, source] of patchedSurfaces()) {
    const f = domFixture(source), dom = f.api.createChatDom();
    dom.input.scrollHeight = 10;
    dom.resizeInput();
    assert.equal(dom.input.style.height, '38px');
    dom.input.scrollHeight = 600;
    dom.input.scrollTop = 77;
    dom.input.value = 'Synthetic multiline draft';
    dom.input.selectionStart = dom.input.value.length;
    dom.resizeInput();
    assert.equal(dom.input.scrollTop, 77);
    dom.input.edit(dom.input.value);
    assert.equal(dom.input.scrollTop, 600);
    dom.input.scrollTop = 90;
    dom.input.edit(dom.input.value, {atEnd: false});
    assert.equal(dom.input.scrollTop, 90);
    const css = f.document.head.children;
    assert.equal(css.length, 0, 'createChatDom本身不创建额外样式或全局监听');
    dom.dispose(); dom.root.remove();
    assert.equal(f.metrics.heardDisposed, 1);
  }
});

test('049真实mount随resize、动态clamp和内容尺寸重摆，关闭幂等撤销observer与全局listener', only049, () => {
  for (const [, source] of patchedSurfaces()) {
    const f = domFixture(source, {width: 400, height: 260});
    let anchor = {x: 390, y: 250}, clamp = {x: 0, y: 0, w: 400, h: 260}, places = 0, closes = 0;
    const mount = f.mount({getAnchor: () => anchor, clamp: () => clamp, onPlace() {places++;}, onClose() {closes++;}});
    assert.equal(typeof mount.refreshLayout, 'function');
    assert.equal(f.window.count('resize'), 1);
    assert.equal(f.document.count('mousedown'), 1);
    assert.equal(f.document.count('keydown'), 1);
    assert.equal(f.observers.length, 1);
    assert.equal(f.observers[0].nodes.has(mount.el), true);
    assert.equal(mount.el.style.maxWidth, 'min(80vw, 392px)');
    assert.equal(mount.el.style.maxHeight, '252px');
    assert.equal(mount.el.style.left, '236px');
    assert.equal(mount.el.style.top, '176px');
    mount.el._rect = {width: 240, height: 130};
    f.observers[0].trigger();
    assert.equal(mount.el.style.left, '156px');
    assert.equal(mount.el.style.top, '126px');
    f.window.innerWidth = 300; f.window.innerHeight = 200;
    clamp = {x: 40, y: 20, w: 240, h: 170};
    anchor = {x: -20, y: -30};
    f.window.emit('resize');
    assert.equal(mount.el.style.maxWidth, 'min(80vw, 232px)');
    assert.equal(mount.el.style.maxHeight, '162px');
    assert.equal(mount.el.style.left, '44px');
    assert.equal(mount.el.style.top, '24px');
    assert.ok(places >= 3);
    mount.close(); mount.close();
    assert.equal(closes, 1);
    assert.equal(f.metrics.heardDisposed, 1);
    assert.equal(mount.el.isConnected, false);
    assert.equal(f.observers[0].disconnected, true);
    assert.equal(f.window.count('resize'), 0);
    assert.equal(f.document.count('mousedown'), 0);
    assert.equal(f.document.count('keydown'), 0);
    assert.equal(f.timers.size, 0);
    const placedAtClose = places;
    f.window.emit('resize'); f.observers[0].trigger();
    assert.equal(places, placedAtClose);
  }
});

test('049原生关闭快捷与发送成功使用同一清理路径，关闭后输入事件不再发送', only049, async () => {
  for (const [, source] of patchedSurfaces()) {
    for (const reason of ['escape', 'outside', 'success']) {
      const f = domFixture(source, {send: () => Promise.resolve({ok: true})});
      let sent = 0;
      const mount = f.mount({onSent() {sent++;}}), input = f.node('dsh-pet-chat-input');
      input.edit('Synthetic closing message');
      if (reason === 'escape') f.document.emit('keydown', {key: 'Escape'});
      else if (reason === 'outside') f.document.emit('mousedown', {target: f.document.body});
      else {f.key(input); await settleAsync();}
      assert.equal(mount.el.isConnected, false, reason);
      assert.equal(sent, Number(reason === 'success'));
      assert.equal(f.window.count('resize'), 0);
      assert.equal(f.observers[0].disconnected, true);
      const sentBefore = f.sends.length;
      f.key(input);
      await settleAsync();
      assert.equal(f.sends.length, sentBefore);
    }
  }
});

test('049桌面真实menu和sendBounds动态读取当前锚点、工作区并同步交互区域', only049, () => {
  const helpers = patchChatHelper049(nativeHelpers()), f = domFixture(helpers['shared-core.js']);
  const showChat = sourceScope(helpers['sprite/menu.js'], '  showChatFromMenu(image, encoded) {', '\n  },').slice(0, -1);
  const sendBounds = sourceScope(helpers['sprite.js'], '  sendBounds(px, py) {', '\n  }');
  const methods = vm.runInNewContext('({' + showChat + ',\n' + sendBounds + '})', {
    window: f.window, BASE: '/synthetic-native-pet', console: {info() {}},
    S: {setVoiceBase() {}, mountChatDialog: options => f.api.mountChatDialog(options)},
  });
  let hit = {right: 330, top: 190}, clamp = {x: 0, y: 0, w: 400, h: 260};
  const metrics = {regions: 0, reports: 0, dirty: 0, busy: 0, interactive: []};
  const sprite = {
    ...methods, pet: {id: 'synthetic-native-menu-pet'}, chatMount: null, chatOpen: false, menuOpen: false,
    hit: {getBoundingClientRect: () => hit}, visibleClampRect: () => clamp, captureEncoded() {},
    syncInputRegions() {metrics.regions++;}, syncInputBusy() {metrics.busy++;},
    setInteractive(value) {metrics.interactive.push(value);},
    fitWindow: () => ({x: 40, y: 20, offsetX: 0, offsetY: 0}),
    reportWindow() {metrics.reports++;}, markPoseDirty() {metrics.dirty++;}, tipOn: false,
  };
  sprite.showChatFromMenu();
  assert.equal(sprite.chatOpen, true);
  assert.equal(sprite.chatMount.el.style.left, '236px');
  assert.equal(sprite.chatMount.el.style.top, '176px');
  hit = {right: 12, top: 4}; clamp = {x: 20, y: 10, w: 260, h: 180};
  sprite.sendBounds(41.2, 22.8);
  assert.equal(sprite.chatMount.el.style.maxWidth, 'min(80vw, 252px)');
  assert.equal(sprite.chatMount.el.style.maxHeight, '172px');
  assert.equal(sprite.chatMount.el.style.left, '24px');
  assert.equal(sprite.chatMount.el.style.top, '14px');
  assert.ok(metrics.regions >= 2);
  assert.equal(metrics.reports, 1);
  assert.equal(metrics.dirty, 1);
  sprite.showChatFromMenu();
  assert.equal(sprite.chatMount, null);
  assert.equal(sprite.chatOpen, false);
  assert.equal(f.window.count('resize'), 0);
  sprite.sendBounds(50, 60);
  assert.equal(metrics.reports, 2, '关闭聊天后原有窗口上报继续工作');
});

const changedFunctions = ['enableAutoResize', 'createChatDom', 'bindSend', 'mountChatDialog'];
function restoreChatBundle(source, native) {
  // 构造旧完整维护输入：仅还原本轮官方chat范围，其余已维护的动画、菜单及余额变化全部保留。
  let old = source.replace(header(source), '');
  old = replaceExactly(old, sourceScope(old, 'const CHAT_CSS = [', '].join("");'), sourceScope(native, 'const CHAT_CSS = [', '].join("");'));
  for (const name of changedFunctions) old = replaceExactly(old, actualFunction(old, name), actualFunction(native, name));
  return old;
}

test('049官方原件及旧完整维护chat范围可升级，网页和三文件helper完整幂等', only049, () => {
  const raw = nativeHelpers(), fixed = patchChatHelper049(raw), client = patchChatClient049(nativeClient);
  assert.equal(patchChatClient049(client), client);
  assert.deepEqual(patchChatHelper049(fixed), fixed);
  const completeClient = patchModularClient049(nativeClient), completeHelpers = patchModularHelper049(raw);
  const oldClient = restoreChatBundle(completeClient, nativeClient);
  const oldHelpers = {...completeHelpers,
    'shared-core.js': restoreChatBundle(completeHelpers['shared-core.js'], raw['shared-core.js']),
    'sprite.js': replaceExactly(completeHelpers['sprite.js'],
      sourceScope(completeHelpers['sprite.js'], '  sendBounds(px, py) {', '\n  }'),
      sourceScope(raw['sprite.js'], '  sendBounds(px, py) {', '\n  }')),
    'sprite/menu.js': replaceExactly(completeHelpers['sprite/menu.js'],
      sourceScope(completeHelpers['sprite/menu.js'], '  showChatFromMenu(image, encoded) {', '\n  },'),
      sourceScope(raw['sprite/menu.js'], '  showChatFromMenu(image, encoded) {', '\n  },')),
  };
  assert.equal(patchChatClient049(oldClient), completeClient);
  assert.deepEqual(patchChatHelper049(oldHelpers), completeHelpers);
  assert.equal(patchModularClient049(completeClient), completeClient);
  assert.deepEqual(patchModularHelper049(completeHelpers), completeHelpers);
  for (const name of ['createCompositionWatch', 'decideEnter']) {
    assert.equal(actualFunction(client, name), actualFunction(nativeClient, name), 'IME原闭包保持');
    assert.equal(actualFunction(fixed['shared-core.js'], name), actualFunction(raw['shared-core.js'], name));
  }
});

test('049重跑缺省保留完整产物语言，可显式切换中英及auto，未知选择拒绝', only049, () => {
  const raw = nativeHelpers();
  const enClient = patchChatClient049(nativeClient, {locale: 'en'});
  const enHelpers = patchChatHelper049(raw, {locale: 'en'});
  assert.equal(patchChatClient049(enClient), enClient);
  assert.deepEqual(patchChatHelper049(enHelpers), enHelpers);
  for (const locale of ['zh-CN', 'auto', 'en']) {
    const client = patchChatClient049(enClient, {locale});
    const helpers = patchChatHelper049(enHelpers, {locale});
    assert.equal(client, patchChatClient049(nativeClient, {locale}));
    assert.deepEqual(helpers, patchChatHelper049(raw, {locale}));
    assert.equal(patchChatClient049(client), client);
    assert.deepEqual(patchChatHelper049(helpers), helpers);
  }
  const modularClient = patchModularClient049(nativeClient, {locale: 'en'});
  const modularHelpers = patchModularHelper049(raw, {locale: 'en'});
  assert.equal(patchModularClient049(modularClient), modularClient);
  assert.deepEqual(patchModularHelper049(modularHelpers), modularHelpers);
  assert.throws(() => patchChatClient049(nativeClient, {locale: 'unknown'}), /anchor/);
  assert.throws(() => patchChatHelper049(raw, {locale: 'unknown'}), /anchor/);
});

test('049chat严格拒绝网页半组、未知完整函数和重复helper，不接受三文件混装', only049, () => {
  const raw = nativeHelpers(), fixed = patchChatHelper049(raw), client = patchChatClient049(nativeClient);
  const rawDom = actualFunction(nativeClient, 'createChatDom'), fixedDom = actualFunction(client, 'createChatDom');
  const unknownDom = replaceExactly(fixedDom, 'function createChatDom(opts = {}) {',
    'function createChatDom(opts = {}) {\n\tvoid "synthetic unknown DOM";');
  for (const [label, value] of [
    ['没有helper', client.replace(header(client), '')],
    ['新helper混旧DOM', replaceExactly(client, fixedDom, rawDom)],
    ['只有新DOM', replaceExactly(nativeClient, rawDom, fixedDom)],
    ['未知完整DOM', replaceExactly(client, fixedDom, unknownDom)],
    ['重复helper', client + '\n' + header(client)],
    ['重复send函数', client + '\n' + actualFunction(client, 'bindSend')],
  ]) assert.throws(() => patchChatClient049(value), /anchor/, label);
  for (const [label, value] of [
    ['只有shared新', {...raw, 'shared-core.js': fixed['shared-core.js']}],
    ['只有sprite旧', {...fixed, 'sprite.js': raw['sprite.js']}],
    ['只有menu旧', {...fixed, 'sprite/menu.js': raw['sprite/menu.js']}],
    ['未知完整sprite', {...fixed, 'sprite.js': fixed['sprite.js'].replace('    this.reportWindow(fit);', '    this.reportWindow(fit);\n    void "synthetic unknown sprite";')}],
    ['重复桌面helper', {...fixed, 'shared-core.js': fixed['shared-core.js'] + '\n' + header(fixed['shared-core.js'])}],
  ]) assert.throws(() => patchChatHelper049(value), /anchor/, label);
});
