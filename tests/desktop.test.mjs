import assert from 'node:assert/strict'
import { test } from 'node:test'

test('桌面桥接保留 Wails 服务名、版本参数及私有草稿写入顺序', async (t) => {
  const calls = []
  const events = []
  globalThis.location = { protocol: 'wails:' }
  globalThis.window = {
    wails: {
      Call: {
        ByName: async (...args) => {
          calls.push(args)
        },
      },
      Events: { On: (name, handler) => events.push([name, handler]) },
    },
  }
  t.after(() => {
    delete globalThis.location
    delete globalThis.window
  })

  const { desktop, native, onDesktop, saveLocal, flushLocal } = await import('../src/services/desktop.ts')
  assert.equal(native, true)
  const handler = () => {}
  onDesktop('workspace-changed', handler)
  assert.deepEqual(events, [['workspace-changed', handler]])
  await desktop.ready(4)
  await desktop.load()
  await desktop.loadAfter(5)
  await desktop.save('{}', 5)
  await desktop.saveBound('{}', 6)
  await desktop.continue('return', 'A', '', 7)
  await desktop.verifyDocument('A', 8, 'doc', 'part', true)
  await desktop.knowledge('project')
  await desktop.handoff('A', 8)
  await desktop.cliPath()
  const writes = [saveLocal('A', 'first'), saveLocal('A', 'second')]
  await flushLocal()
  await desktop.finishClose(4, true)
  await Promise.all(writes)
  assert.deepEqual(calls, [
    ['main.Desktop.Ready', 4],
    ['main.Store.Load'],
    ['main.Store.LoadAfter', 5],
    ['main.Desktop.Save', '{}', 5],
    ['main.Desktop.SaveBound', '{}', 6],
    ['main.Desktop.Continue', 'return', 'A', '', 7],
    ['main.Store.VerifyDocument', 'A', 8, 'doc', 'part', true],
    ['main.Store.Knowledge', 'project'],
    ['main.Store.Handoff', 'A', 8],
    ['main.Store.CLIPath'],
    ['main.Store.SavePrivate', 'A', 'first'],
    ['main.Store.SavePrivate', 'A', 'second'],
    ['main.Desktop.FinishClose', 4, true],
  ])
})
