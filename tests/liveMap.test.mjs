import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { createHash } from 'node:crypto'
import { effectScope, ref } from 'vue'
import { mapDigest } from '../src/features/structure/mapDigest.ts'
import { reviewedCatalog, routeLinks } from '../src/features/structure/reviewedCatalog.ts'

// Resolve the same extensionless TS imports as Vite without opening a dev server.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('.ts') && specifier.startsWith('.') && !specifier.endsWith('.ts'))
      return next(specifier + '.ts', context)
    return next(specifier, context)
  },
})
globalThis.location = { protocol: 'wails:' }
const { desktop } = await import('../src/services/desktop.ts')
const { state } = await import('../src/stores/workspace.ts')
const { useLiveMap } = await import('../src/features/structure/liveMap.ts')
const { featurePaths } = await import('../src/features/structure/featureTree.ts')
hooks.deregister()
after(() => {
  delete globalThis.location
  delete globalThis.window
  delete globalThis.document
})

const project = '隔离工程'
const path = ['模块', '工作组']
const assignment = { priority: 'P1', path, title: '导入', taskId: 'local', role: 'delivery' }
const view = (overrides = {}) => ({
  project,
  version: 1,
  bound: ['local'],
  reviewed: false,
  groups: [],
  round: [assignment],
  ...overrides,
})
const task = (overrides = {}) => ({ id: 'local', title: '整理清单', date: 10, project, status: '进行中', ...overrides })
const proof = (overrides = {}) => ({
  module: '导入',
  revision: 'a',
  environment: 'Mac 本机',
  proof: '通过',
  agent: '测试',
  at: 5,
  ...overrides,
})
const tick = () => new Promise((resolve) => setImmediate(resolve))
function setup(t, initial = [task()], engineering = {}, hidden = false) {
  const requests = []
  const timers = new Map()
  let id = 0
  const schedule = (fn, ms) => {
    timers.set(++id, { fn, ms })
    return id
  }
  const clear = (key) => timers.delete(key)
  globalThis.window = Object.assign(new EventTarget(), {
    setTimeout: schedule,
    setInterval: schedule,
    clearTimeout: clear,
    clearInterval: clear,
    wails: {
      Call: { ByName: (...args) => new Promise((resolve, reject) => requests.push({ args, resolve, reject })) },
    },
  })
  globalThis.document = Object.assign(new EventTarget(), { hidden })
  Object.assign(state, {
    plans: [],
    engineering,
    focus: '',
    continuity: undefined,
    allowCLI: true,
    allowTasks: true,
  })
  const key = ref(project),
    rows = ref(initial)
  const scope = effectScope()
  const live = scope.run(() =>
    useLiveMap(
      () => key.value,
      () => rows.value,
    ),
  )
  t.after(() => scope.stop())
  return {
    ...live,
    rows,
    key,
    scope,
    requests,
    timers,
    focus: () => window.dispatchEvent(new Event('focus')),
    leaf: () => live.map.value.groups[0].items[0],
  }
}

test('桌面方法参数、隐藏入口及报告打开结果', async (t) => {
  const { requests } = setup(t)
  assert.deepEqual(requests[0].args, ['main.Store.FunctionMap', project])
  const reports = desktop.architectureReports(project)
  assert.deepEqual(requests[1].args, ['main.Store.ArchitectureReports', project])
  requests[1].resolve({ generatedAt: '' })
  assert.deepEqual(await reports, { generatedAt: '' })
  for (const kind of ['product', 'tech', 'audit']) {
    const result = desktop.openArchitectureReport(project, kind)
    const last = requests.at(-1)
    assert.deepEqual(last.args, ['main.Store.OpenArchitectureReport', project, kind])
    last.resolve(kind !== 'audit')
    assert.equal(await result, kind !== 'audit')
  }
})

test('仅本轮分组，最新任务状态、环境复验与单步范围实时生效', async (t) => {
  const { requests, map, rows, leaf, focus } = setup(t, [task()], {
    slot: { project, continuation: { version: 1, current: 'local', stack: [] } },
  })
  requests[0].resolve(view())
  await tick()
  assert.deepEqual(map.value.current, path)
  assert.deepEqual(map.value.groups[0].taskIds, ['local'])
  assert.deepEqual(leaf().taskIds, ['local'])
  assert.equal(leaf().state, '待核实')
  rows.value[0].evidence = [proof()]
  assert.equal(leaf().state, '验证通过')
  rows.value[0].evidence.push(proof({ revision: 'b', environment: 'Windows 实机' }))
  assert.equal(leaf().state, '待复验')
  rows.value = [task({ status: '已阻塞' })]
  assert.equal(leaf().state, '受阻')
  rows.value = [task({ status: '已完成' })]
  assert.equal(leaf().state, '已完成')
  assert.equal(requests.length, 1)
  focus()
  requests[1].resolve(view({ version: 2, round: [{ ...assignment, role: 'step' }] }))
  await tick()
  assert.equal(map.value.version, 2)
  assert.equal(leaf().state, '待核实')
  assert.match(leaf().finding, /步骤已完成/)
  rows.value = [task({ evidence: [proof()] })]
  assert.match(leaf().finding, /步骤验证通过/)
  focus()
  requests[2].resolve(view({ version: 3, round: [{ ...assignment, decision: '搁置' }] }))
  await tick()
  assert.equal(leaf().state, '仅规划')
})

test('连续任务替换合并为一次刷新，工程重新授权隔离同名旧请求', async (t) => {
  const { requests, rows, map, timers, scope } = setup(t)
  requests[0].resolve(view())
  await tick()
  rows.value = [task(), task({ id: 'next' })]
  await tick()
  rows.value = [...rows.value]
  await tick()
  const pending = [...timers].filter(([, timer]) => timer.ms === 200)
  assert.equal(pending.length, 1)
  assert.equal(requests.length, 1)
  const [[id, timer]] = pending
  timers.delete(id)
  timer.fn()
  assert.equal(requests.length, 2)
  requests[1].resolve(view({ bound: ['local', 'next'], round: [{ ...assignment, taskId: 'next' }] }))
  await tick()
  assert.deepEqual(map.value.groups[0].taskIds, ['next'])
  state.engineering = { first: { project } }
  assert.deepEqual(map.value.groups, [])
  state.engineering = { second: { project } }
  requests[3].resolve(view())
  requests[2].resolve(view({ version: 100 }))
  await tick()
  assert.equal(map.value.version, 1)
  rows.value = []
  await tick()
  scope.stop()
  assert.equal(timers.size, 0)
})

test('同名操作只关联明确路径，跨工程、演示、插单、重复编号及撤销绑定降级', async (t) => {
  const { requests, rows, map, focus } = setup(t, [task({ status: '已完成' })])
  const groups = ['模块', '另一模块'].map((branch) => ({ branch, name: '工作组', items: ['导入', '其他操作'] }))
  requests[0].resolve(view({ groups }))
  await tick()
  const [first, other] = map.value.groups
  assert.deepEqual(first.items[0].taskIds, ['local'])
  assert.deepEqual(first.items[1].taskIds, [])
  assert.deepEqual(other.taskIds, [])
  for (const list of [
    [task({ project: '另一个工程' })],
    [task({ demo: true })],
    [task({ intent: '临时插单' })],
    [task(), task()],
  ]) {
    rows.value = list
    assert.deepEqual(map.value.groups[0].taskIds, [])
    assert.equal(map.value.round[0].taskId, undefined)
  }
  rows.value = [task()]
  focus()
  requests[1].resolve(view({ groups, bound: ['different'] }))
  await tick()
  assert.deepEqual(map.value.groups[0].taskIds, [])
})

test('工程切换、乱序、超时、断开、撤权与卸载清除旧投影', async (t) => {
  const { requests, focus, map, key, unavailable, loading, timers, scope } = setup(t)
  key.value = '乙'
  key.value = project
  requests[2].resolve(view({ version: 4 }))
  requests[1].resolve(view({ project: '乙', version: 5 }))
  requests[0].resolve(view({ version: 6 }))
  await tick()
  assert.equal(map.value.version, 4)
  focus()
  focus()
  assert.equal(requests.length, 4)
  requests[3].resolve(view({ version: 2 }))
  await tick()
  assert.equal(map.value.version, 4)
  focus()
  requests[4].reject(Error('offline'))
  await tick()
  assert.equal(unavailable.value, true)
  assert.deepEqual(map.value.groups, [])
  focus()
  const [timer, { fn }] = [...timers].find(([, v]) => v.ms === 5000)
  timers.delete(timer)
  fn()
  requests[5].resolve(view({ version: 8 }))
  await tick()
  assert.equal(loading.value, false)
  assert.deepEqual(map.value.groups, [])
  focus()
  requests[6].resolve(view({ version: 7 }))
  await tick()
  assert.equal(map.value.version, 7)
  state.allowTasks = false
  assert.deepEqual(map.value.groups, [])
  state.allowTasks = true
  scope.stop()
  requests[7].resolve(view({ version: 9 }))
  focus()
  await tick()
  assert.equal(timers.size, 0)
  assert.equal(requests.length, 8)
  assert.deepEqual(map.value.groups, [])
})

test('缺授权、项目不符、损坏快照和空数据严格降级', async (t) => {
  const { requests, focus, map, unavailable } = setup(t)
  for (const response of [
    null,
    view({ project: '外部' }),
    view({ round: [] }),
    view({ bound: [] }),
    view({ groups: [null] }),
    view({ version: -1 }),
  ]) {
    focus()
    requests.at(-1).resolve(response)
    await tick()
    assert.equal(unavailable.value, true)
    assert.deepEqual(map.value.groups, [])
  }
})

test('路线和历史摘要与标准 UTF-8 SHA-256 前缀一致', () => {
  for (const text of [
    '',
    project,
    'a'.repeat(55),
    '🎯'.repeat(16),
    JSON.stringify([[proof(), proof({ revision: '后续' })]]),
  ])
    assert.equal(mapDigest(text), createHash('sha256').update(text).digest('hex').slice(0, 24))
})

test('受审范围只匹配授权路线和完整操作路径，局部证据与历史隔离', async (t) => {
  const codes = ['A1', 'C1', 'C2', 'C3', 'D3']
  const steps = codes.map((code) => ({ code, taskId: code, title: routeLinks[code][0] }))
  const { requests, rows, map, focus } = setup(
    t,
    steps.map((s) => task({ id: s.code, title: s.title })),
  )
  state.plans = [
    { project, id: 'route24-' + mapDigest(project), title: 'PlanBuoy 1.0 开发路线', phases: [{ steps }], cursor: 'C1' },
  ]
  const groups = Object.entries(reviewedCatalog).flatMap(([branch, groups]) =>
    Object.entries(groups).map(([name, ops]) => ({ branch, name, items: Object.keys(ops) })),
  )
  const snapshot = view({ groups, bound: [...codes, 'extra', 'extra2'], round: [] })
  requests[0].resolve(snapshot)
  await tick()
  const op = (name) => map.value.groups.flatMap((g) => g.items).find((i) => i.name === name)
  assert.equal(op('关窗后快速记录').source, undefined)
  assert.equal(op('从任务反查节点').routeTaskId, undefined)
  focus()
  requests[1].resolve({ ...snapshot, reviewed: true })
  await tick()
  assert.equal(op('关窗后快速记录').state, '验证通过')
  assert.deepEqual(map.value.current, ['项目与计划', '路线与推荐'])
  assert.equal(op('从任务反查节点').state, '待复验')
  assert.equal(op('从任务反查节点').routeTaskId, 'C3')
  assert.ok(featurePaths(map.value, 'C3').some((path) => path.join('/') === '项目架构/关联与定位/从任务反查节点'))
  assert.equal(op('Windows 托盘提醒').routeTaskId, 'D3')
  assert.deepEqual(op('Windows 托盘提醒').taskIds, [])
  assert.equal(op('Windows 托盘提醒').state, '待核实')
  assert.equal(op('Windows 托盘提醒').follow, '先实现 Windows 托盘，再用实机核对计数与跳转')
  assert.deepEqual(op('从任务反查节点').taskIds, [])
  rows.value[3].evidence = [proof({ module: '从任务反查节点' })]
  assert.equal(op('从任务反查节点').state, '验证通过')
  assert.deepEqual(op('从任务反查节点').taskIds, ['C3'])
  assert.equal(featurePaths(map.value, 'C3').filter((path) => path.at(-1) === '从任务反查节点').length, 1)
  assert.equal(op('从任务反查节点').routeTaskId, 'C3')
  assert.deepEqual(op('从节点关联任务').taskIds, [])
  assert.equal(op('从节点关联任务').state, '待复验')
  rows.value[1].evidence = [proof({ module: 'Codex 侧栏功能地图', environment: '浏览器模拟宿主' })]
  assert.equal(op('浏览功能与返回当前').source, '浏览器模拟')
  rows.value.push(task({ id: 'extra', title: '关窗后快速记录', status: '已完成' }))
  assert.equal(op('关窗后快速记录').state, '已完成')
  rows.value.push(task({ id: 'extra2', title: '关窗后快速记录' }))
  assert.equal(op('关窗后快速记录').state, '待核实')
  state.plans[0].phases[0].steps[0].title = '已更换'
  assert.equal(op('从任务反查节点').source, undefined)
  assert.equal(op('从任务反查节点').routeTaskId, undefined)
})

test('WKWebView 隐藏启动、任务替换和切换工程均主动读取，失败后聚焦可恢复', async (t) => {
  const { requests, rows, key, map, timers, loading, unavailable, focus } = setup(t, [task()], {}, true)
  assert.equal(requests.length, 1)
  assert.deepEqual(requests[0].args, ['main.Store.FunctionMap', project])
  assert.equal(loading.value, true)
  requests[0].resolve(view())
  await tick()
  assert.deepEqual(map.value.groups[0].taskIds, ['local'])
  document.dispatchEvent(new Event('visibilitychange'))
  const poll = [...timers.values()].find((timer) => timer.ms === 10000)
  poll.fn()
  assert.equal(requests.length, 1)

  rows.value = [task({ id: 'new' })]
  await tick()
  const [id, scheduled] = [...timers].find(([, timer]) => timer.ms === 200)
  timers.delete(id)
  scheduled.fn()
  requests[1].resolve(view({ version: 2, bound: ['new'], round: [{ ...assignment, taskId: 'new' }] }))
  await tick()
  assert.deepEqual(map.value.groups[0].taskIds, ['new'])

  key.value = '另一个工程'
  assert.deepEqual(requests[2].args, ['main.Store.FunctionMap', key.value])
  assert.equal(loading.value, true)
  assert.deepEqual(map.value.groups, [])
  requests[2].reject(new Error('offline'))
  await tick()
  assert.equal(unavailable.value, true)
  focus()
  requests[3].resolve(
    view({ project: key.value, groups: [{ branch: '新模块', name: '新组', items: ['操作'] }], round: [] }),
  )
  await tick()
  assert.equal(unavailable.value, false)
  assert.equal(map.value.groups[0].name, '新组')
})

test('页面隐藏暂停轮询，回到前台更新，任务原地加入只刷新一次', async (t) => {
  const { requests, rows, map, timers } = setup(t)
  requests[0].resolve(view())
  await tick()
  const poll = [...timers.values()].find((item) => item.ms === 10000)
  document.hidden = true
  poll.fn()
  assert.equal(requests.length, 1)
  document.hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(requests.length, 2)
  rows.value.push(task({ id: 'new' }))
  await tick()
  const [id, scheduled] = [...timers].find(([, timer]) => timer.ms === 200)
  timers.delete(id)
  scheduled.fn()
  assert.equal(requests.length, 3)
  requests[2].resolve(view({ version: 2, bound: ['local', 'new'], round: [{ ...assignment, taskId: 'new' }] }))
  requests[1].resolve(view())
  await tick()
  assert.deepEqual(map.value.groups[0].taskIds, ['new'])
  assert.equal(map.value.version, 2)
})
