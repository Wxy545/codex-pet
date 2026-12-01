import {createHash} from 'node:crypto';

const ERROR = 'harness-throw-frame-049-anchor-mismatch';
const START = '// codex-pet-throw-frame-049\n';
const END = '// codex-pet-throw-frame-049-end';
const count = (source, text) => source.split(text).length - 1;
const fail = () => {throw Error(ERROR);};
const digest = source => createHash('sha256').update(source).digest('hex');

// 固定 0.4.9 官方原件与本项目既有完整产物的这些函数相同；只校验当前输入，不读取测试原件回填。
const STEP = {start: 'const throwStep = (', end: '\n};', sha256: 'd931f1b2b6f3d5c32286b16cf37d0b1c2e4009caa1d0eaf5bcd201a10a202568'};
const REGION_STEP = {start: 'const throwStepRegion = (', end: '\n};', sha256: 'b55e938acd6ff50e41d217a6e80e872b4a3cb35bb559c1e668f817935c72511a'};
const SUBSTEPS = {start: 'const throwSubsteps = (', end: '\n};', sha256: '313b2c78f4a0cad2f8f51ed456f3ef05d798984730711d765e62a641e25e0903'};

// 择取 857bb688 的纯物理归约：单步直通，多步保留触边、最大撞击与去重接触面。
// 既有落地 Q 弹消费 contacts，不增加撞击动画、配置、IPC 或角色素材。
const FRAME_COMMON = `const runThrowSubsteps = (s, dtRaw, step) => {
\tconst substeps = throwSubsteps(s.vx, s.vy, dtRaw);
\tif (substeps === 1) return step(s, dtRaw);
\tconst subDt = Math.min(Math.max(dtRaw, 0), MAX_STEP_DT) / substeps;
\tlet res = step(s, subDt);
\tlet bounced = res.bounced;
\tlet hit = res.hit;
\tconst contacts = [...res.contacts];
\tfor (let i = 1; i < substeps && !res.atRest; i++) {
\t\tres = step(res, subDt);
\t\tif (res.bounced) bounced = true;
\t\tif (res.hit !== null && (hit === null || res.hit.speed > hit.speed)) hit = res.hit;
\t\tfor (const edge of res.contacts) if (!contacts.includes(edge)) contacts.push(edge);
\t}
\treturn { ...res, bounced, hit, contacts };
};
const throwFrame = (s, dtRaw, b, physics = DEFAULT_PHYSICS, gravity) =>
\trunThrowSubsteps(s, dtRaw, (cur, subDt) => throwStep(cur, subDt, b, physics, gravity));
`;
const FRAME_REGION = `const throwFrameRegion = (s, dtRaw, space, physics = DEFAULT_PHYSICS, lockScreen = -1, gravity) =>
\trunThrowSubsteps(s, dtRaw, (cur, subDt) => throwStepRegion(cur, subDt, space, physics, lockScreen, gravity));
`;
const frameBlock = desktop => '\n' + START + FRAME_COMMON + (desktop ? FRAME_REGION : '') + END;

const FLIGHT_INTEGRATE = `function integrateFlight(state, dt, bounds, physics, gravity) {
\tconst substeps = throwSubsteps(state.vx, state.vy, dt);
\tlet res = throwStep(state, dt / substeps, bounds, physics, gravity);
\t/** 子步里只保留最重的一次撞击：一帧震一下就够了。 */
\tlet hit = res.hit;
\tfor (let i = 1; i < substeps && !res.atRest; i++) {
\t\tres = throwStep(res, dt / substeps, bounds, physics, gravity);
\t\tif (res.hit !== null && (hit === null || res.hit.speed > hit.speed)) hit = res.hit;
\t}
\treturn {
\t\t...res,
\t\thit
\t};
}`;
const FLIGHT_INTEGRATE_FIXED = `function integrateFlight(state, dt, bounds, physics, gravity) {
\treturn throwFrame(state, dt, bounds, physics, gravity);
}`;

const WEB_SPECS = [
  {start: 'function integrateFlight(', end: '\n}', sha256: 'a9eb7bd3f29b0a3e23484817d3b452751be1266ee1c58f07576cd7b449fc0bba',
    changes: [[FLIGHT_INTEGRATE, FLIGHT_INTEGRATE_FIXED]]},
  {start: 'function createFlight(', end: '\n}', sha256: '817ff5d09c4750333055d96db5695c6f757aa7d11e257f584ff39b8ca720e77d',
    // 既有 native-balance 为脚下状态条预留地面高度；完整投影同样核对摘要，输出保留该高度。
    footerSha256: '5e43a2fd04a99ef63bad580db97c61ad822f74acccf0798128185ff3c9efcb6f',
    changes: [[`\t\t\tconst grounded = current$1.y >= bounds.maxY - 1;
\t\t\tif (res.bounced && grounded && !prevGrounded) deps.onLanding(fallingVy);
\t\t\tprevGrounded = grounded;`, `\t\t\t// 本帧中途触底也触发一次挤压；弹离地面后解锁，贴地微跳不连发。
\t\t\tconst hitFloor = res.contacts.includes("floor");
\t\t\tconst nearFloor = current$1.y >= bounds.maxY - 1;
\t\t\tif (hitFloor && !prevGrounded) deps.onLanding(fallingVy);
\t\t\tprevGrounded = (hitFloor || prevGrounded) && nearFloor;`]]},
];

const MOTION_SPEC = {
  start: '  startThrow(px, py, vx, vy) {', end: '\n  },',
  sha256: '05c62bccf9d6506fcfa9a202dcd2e8c370b5f7eb2d58c86f1c06e8d641ab14eb',
  changes: [
    [`      // 细分积分：弹弓没有速度上限，一帧可能跨过上百 px；不拆会跳过落地/反弹那几帧，
      // Q 弹、地面摩擦与 atRest 判定都会漏。普通甩抛算出 1 步，与单步积分逐位相同。
      const substeps = S.throwSubsteps(state.vx, state.vy, dt);
      let res = S.throwStepRegion(state, dt / substeps, sp, this.physics, lockScreen);
      for (let i = 1; i < substeps && !res.atRest; i++) {
        res = S.throwStepRegion(res, dt / substeps, sp, this.physics, lockScreen);
      }`, `      // 帧级归约保留前序子步的撞击与触边，避免同帧反弹离边后被末子步覆盖。
      const res = S.throwFrameRegion(state, dt, sp, this.physics, lockScreen);`],
    [`      // 落地 Q 弹：只在空中→地面转换帧触发一次，力度随冲击速度；「地面」是当前所在屏的底边。
      const curBounds = sp.bounds[res.screen] || sp.bounds[0];
      const grounded = curBounds ? res.y >= curBounds.maxY - 1 : false;
      if (res.bounced && grounded && !prevGrounded) {
        const frontEl = this.front === 0 ? this.videoA : this.videoB;
        this.startSquash(frontEl, S.landingSquash(fallingVy));
      }
      prevGrounded = grounded;`, `      // 本帧触底且未锁定时挤压一次；弹离当前屏底边才解锁，跨屏缝没有 floor 就不触发。
      const hitFloor = res.contacts.includes('floor');
      const curBounds = sp.bounds[res.screen] || sp.bounds[0];
      const nearFloor = curBounds ? res.y >= curBounds.maxY - 1 : false;
      if (hitFloor && !prevGrounded) {
        const frontEl = this.front === 0 ? this.videoA : this.videoB;
        this.startSquash(frontEl, S.landingSquash(fallingVy));
      }
      prevGrounded = (hitFloor || prevGrounded) && nearFloor;`],
  ],
};
const EXPORTS_BEFORE = 'exports.throwStep = throwStep\n';
const EXPORTS_AFTER = 'exports.throwFrame = throwFrame\nexports.throwFrameRegion = throwFrameRegion\n' + EXPORTS_BEFORE;

function sourceText(input) {
  if (typeof input !== 'string') fail();
  return input.replaceAll('\r\n', '\n');
}

function scopeOf(source, spec) {
  if (count(source, spec.start) !== 1) fail();
  const start = source.indexOf(spec.start), stop = source.indexOf(spec.end, start + spec.start.length);
  if (stop < 0) fail();
  return source.slice(start, stop + spec.end.length);
}

function inspectScope(source, spec) {
  const current = scopeOf(source, spec);
  let native = current;
  const modes = new Set();
  for (const [before, after] of [...spec.changes].reverse()) {
    const afterCount = count(native, after), beforeCount = count(native.replaceAll(after, ''), before);
    if (afterCount + beforeCount !== 1) fail();
    modes.add(afterCount === 1);
    if (afterCount === 1) native = native.replace(after, () => before);
  }
  const nativeDigest = digest(native);
  if (modes.size !== 1 || (nativeDigest !== spec.sha256 && nativeDigest !== spec.footerSha256)) fail();
  const patched = spec.changes.reduce((text, [before, after]) => {
    if (count(text, before) !== 1) fail();
    return text.replace(before, () => after);
  }, native);
  return {current, native, patched, mode: modes.has(true)};
}

function inspectBlock(source, desktop) {
  const starts = count(source, START), ends = count(source, END), block = frameBlock(desktop);
  if (starts !== ends || starts > 1 || starts === 1 && count(source, block) !== 1) fail();
  return {mode: starts === 1, source: starts === 1 ? source.replace(block, '') : source};
}

function verifyNativePhysics(source, desktop) {
  for (const spec of desktop ? [STEP, REGION_STEP, SUBSTEPS] : [STEP, SUBSTEPS]) {
    if (digest(scopeOf(source, spec)) !== spec.sha256) fail();
  }
  for (const constant of ['const MAX_STEP_DT = .05;', 'const SUBSTEP_PX = 8;', 'const SUBSTEP_MAX = 64;']) {
    if (count(source, constant) !== 1) fail();
  }
  // 已还原的范围之外仍有本轮名称，说明是重复、残缺或陌生实现，不能当作旧产物升级。
  for (const token of ['codex-pet-throw-frame-049', 'runThrowSubsteps', 'throwFrame']) {
    if (source.includes(token)) fail();
  }
}

function inspectClient(input) {
  const block = inspectBlock(sourceText(input), false);
  const plans = WEB_SPECS.map(spec => inspectScope(block.source, spec));
  if (plans.some(plan => plan.mode !== block.mode)) fail();
  let native = block.source;
  for (const plan of plans) native = native.replace(plan.current, () => plan.native);
  verifyNativePhysics(native, false);
  return {native, plans};
}

function inspectExports(source) {
  const after = count(source, EXPORTS_AFTER), before = count(source.replaceAll(EXPORTS_AFTER, ''), EXPORTS_BEFORE);
  if (after + before !== 1) fail();
  return {mode: after === 1, source: after === 1 ? source.replace(EXPORTS_AFTER, EXPORTS_BEFORE) : source};
}

function inspectHelper(files) {
  if (!files || typeof files !== 'object' || Array.isArray(files)) fail();
  const block = inspectBlock(sourceText(files['shared-core.js']), true);
  const exports = inspectExports(block.source);
  const motion = sourceText(files['sprite/motion.js']), plan = inspectScope(motion, MOTION_SPEC);
  if (exports.mode !== block.mode || plan.mode !== block.mode) fail();
  const native = {...files, 'shared-core.js': exports.source, 'sprite/motion.js': motion.replace(plan.current, () => plan.native)};
  verifyNativePhysics(native['shared-core.js'], true);
  for (const token of ['codex-pet-throw-frame-049', 'runThrowSubsteps', 'throwFrame']) {
    if (native['sprite/motion.js'].includes(token)) fail();
  }
  return {native, plan};
}

function addFrameBlock(source, desktop) {
  const substeps = scopeOf(source, SUBSTEPS);
  return source.replace(substeps, () => substeps + frameBlock(desktop));
}

/** 只给旧完整摘要验证使用：还原本轮已知组，保留聊天、几何、角色与物理默认等其它修改。 */
export function normalizeThrowFrameClient049(input) {
  return inspectClient(input).native;
}

/** 固定 0.4.9 网页：归约本帧碰撞，并修复既有 CSS 落地 Q 弹的接地锁。 */
export function patchThrowFrameClient049(input) {
  const {native, plans} = inspectClient(input);
  let source = addFrameBlock(native, false);
  for (const plan of plans) source = source.replace(plan.native, () => plan.patched);
  return source;
}

/** helper 的归约、导出与消费方必须完整成组；归一化结果仅供旧摘要验证，不能代替实际输出。 */
export function normalizeThrowFrameHelper049(files) {
  return inspectHelper(files).native;
}

/** 桌面只改 shared 纯物理函数及 startThrow，不修改碰撞 IPC、播放链或素材。 */
export function patchThrowFrameHelper049(files) {
  const {native, plan} = inspectHelper(files);
  return {...native,
    'shared-core.js': addFrameBlock(native['shared-core.js'], true).replace(EXPORTS_BEFORE, EXPORTS_AFTER),
    'sprite/motion.js': native['sprite/motion.js'].replace(plan.native, () => plan.patched),
  };
}
