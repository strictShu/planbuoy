import { test } from 'node:test'
import assert from 'node:assert/strict'
import { updateEvidence, checks, evidenceText } from '../src/features/evidence/evidence.ts'

const change = (old, revision, environment = '', proof = '', module = '任务与断点') =>
  updateEvidence(old, { module, revision, environment, proof }, 'Codex', 1234)
const initial = change(undefined, 'A', '模拟', '回归 12 项通过')
test('同模块改动后提示复验，保留原证据，复验通过后解除', () => {
  const changed = change(initial, 'B')
  assert.equal(checks(changed)[0].state, '待复验')
  assert.equal(checks(changed)[0].previous.revision, 'A')
  assert.match(evidenceText(changed), /A.*回归 12 项通过/)
  assert.equal(initial.length, 1)
  const retest = change(changed, 'B', '模拟', '复验通过')
  assert.equal(checks(retest)[0].state, '已验证')
  assert.equal(retest.length, 3)
  assert.equal(retest[0].proof, '回归 12 项通过')
})
test('模拟与实机相互独立，更新其他模块不影响旧证据', () => {
  const before = change(initial, 'A', '实机', '关窗汇报通过')
  const both = change(before, 'B', '模拟', '模拟通过')
  const list = checks(change(both, 'B', '', '', '菜单栏'))
  assert.equal(list.find((x) => x.environment === '实机').state, '待复验')
  assert.equal(list.find((x) => x.environment === '模拟').state, '已验证')
  assert.equal(list.find((x) => x.module === '菜单栏').state, '已实现')
  assert.equal(list[0].state, '待复验')
})
test('拒绝旧版本、残缺信息和重复证据，普通汇报保留原记录', () => {
  const changed = change(initial, 'B')
  assert.throws(() => change(changed, 'A', '模拟', '迟到的证据'), /历史版本/)
  assert.throws(() => change(initial, 'B', '模拟'), /环境/)
  assert.throws(() => change(initial, 'B', '', '证据'), /环境/)
  assert.throws(() => change(initial, ''), /版本/)
  assert.deepEqual(change(initial, 'A', '模拟', '回归 12 项通过'), initial)
  assert.deepEqual(updateEvidence(initial, {}, 'Codex', 10), initial)
  assert.deepEqual(checks(undefined), [])
})
