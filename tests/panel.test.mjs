import { test } from 'node:test'
import assert from 'node:assert/strict'
import { panelTasks } from '../src/features/task/panel.ts'

const item = (id, status = '等我确认', demo = false) => ({ id, status, demo })

test('重复汇报、查看和重启不累加提醒，离开待确认后消除', () => {
  const t = item('B4')
  const state = [t, item('C1', '待办')]
  for (const tasks of [state, [{ ...t, note: '补充依据' }, state[1]], JSON.parse(JSON.stringify(state))]) {
    const view = panelTasks(tasks, 'B4')
    assert.equal(view.reviewCount, 1)
    assert.equal(view.singleReview, 'B4')
    assert.deepEqual(view.rows.map((x) => x.id), ['C1'])
  }
  for (const status of ['进行中', '已阻塞', '已完成', '待办']) {
    assert.equal(panelTasks([item('B4', status)]).reviewCount, 0)
  }
  assert.equal(panelTasks([]).reviewCount, 0)
})

test('非主线待确认任务也能定位，多项时使用筛选，演示任务不触发菜单栏提醒', () => {
  const demo = item('demo', '等我确认', true)
  const main = item('B4', '进行中')
  assert.equal(panelTasks([demo]).reviewCount, 0)
  const tasks = [demo, main, item('X', '已阻塞'), item('C1')]
  assert.equal(panelTasks(tasks, 'B4').singleReview, 'C1')
  const more = panelTasks([...tasks, item('C2')], 'B4')
  assert.deepEqual(more.counts, [2, 1, 1])
  assert.equal(more.reviewCount, 2)
  assert.equal(more.singleReview, undefined)
  assert.deepEqual(more.rows.map((x) => x.id), ['C1', 'C2'])
})
