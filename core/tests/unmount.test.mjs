// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Every onMount that was called gets exactly one onUnmount, however the ui-plugin ends: taken off
// the page, failed later, failed while mounting, or thrown from onMount itself.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSwitchboard, fluiddAdapter, resolveTile } from '../index.mjs'
import { PRINTER_URL, fakeDatabase, fakeHost, oldUiPluginModule, uiPluginModule } from './fake-host.mjs'

const ownToolhead = { name: 'OwnToolhead' }

function brokenPatch () {
  throw new Error('bad patch')
}

function drawToolhead (host) {
  resolveTile(host.registry, 'toolhead-card', { ToolheadCard: ownToolhead })
}

function nextTurn () {
  return new Promise(resolve => setImmediate(resolve))
}

test('an onMount that throws still gets its onUnmount once, and the api refuses calls from it', async () => {
  const kept = {}
  const unmountSends = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'broken.mjs': uiPluginModule({
        id: 'broken',
        onMount: async function keepApiThenThrow (api) {
          kept.api = api
          throw new Error('no camera found')
        },
        onUnmount: function sendFromUnmount () { unmountSends.push(kept.api.gcode('M115')) }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)

  assert.equal(switchboard.state.uiPlugins[0].status, 'failed')
  assert.equal(unmountSends.length, 1)
  await assert.rejects(unmountSends[0], /has stopped/)
  switchboard.stop()
  assert.equal(unmountSends.length, 1, 'not again when it is taken off the page')
})

test('a UI plugin that fails after its onMount ended is unmounted once, and not again when it is taken off the page', async () => {
  const unmounts = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'toolhead.mjs': uiPluginModule({
        id: 'toolhead-extra',
        onMount: function patchToolhead (api) { api.patchTile('toolhead', brokenPatch) },
        onUnmount: function recordUnmount () { unmounts.push('toolhead-extra') }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)

  drawToolhead(host)
  await nextTurn()
  assert.equal(switchboard.state.uiPlugins[0].status, 'failed')
  assert.deepEqual(unmounts, ['toolhead-extra'])
  switchboard.stop()
  assert.deepEqual(unmounts, ['toolhead-extra'])
})

test('a UI plugin that fails while its onMount still runs is unmounted once, when that onMount ends', async () => {
  const gate = {}
  const unmounts = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'toolhead.mjs': uiPluginModule({
        id: 'toolhead-extra',
        onMount: async function patchThenWait (api) {
          api.patchTile('toolhead', brokenPatch)
          await new Promise(resolve => { gate.open = resolve })
        },
        onUnmount: function recordUnmount () { unmounts.push('toolhead-extra') }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  const starting = switchboard.start(PRINTER_URL)
  await nextTurn()

  drawToolhead(host)
  await nextTurn()
  assert.equal(switchboard.state.uiPlugins[0].status, 'failed')
  assert.deepEqual(unmounts, [], 'not while its onMount still runs')
  gate.open()
  await starting
  assert.deepEqual(unmounts, ['toolhead-extra'])
  switchboard.stop()
  assert.deepEqual(unmounts, ['toolhead-extra'], 'not again when it is taken off the page')
})

test('an onUnmount that throws or rejects is logged, and the other UI plugins still unmount', async (context) => {
  const loggedErrors = context.mock.method(console, 'error', function keepQuiet () {})
  const unmounts = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'a-rejecting.mjs': uiPluginModule({
        id: 'rejecting',
        onMount: function mountNothing () {},
        onUnmount: async function rejectUnmount () { throw new Error('socket gone') }
      }),
      'b-throwing.mjs': uiPluginModule({
        id: 'throwing',
        onMount: function mountNothing () {},
        onUnmount: function throwUnmount () { throw new Error('timer gone') }
      }),
      'c-fine.mjs': uiPluginModule({
        id: 'fine',
        onMount: function mountNothing () {},
        onUnmount: function recordUnmount () { unmounts.push('fine') }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)

  switchboard.stop()
  await nextTurn()
  assert.deepEqual(unmounts, ['fine'])
  assert.deepEqual(loggedErrors.mock.calls.map(call => call.arguments[0]).sort(), [
    'Switchboard: unmounting the UI plugin rejecting failed.',
    'Switchboard: unmounting the UI plugin throwing failed.'
  ])
})

test('a UI plugin whose onMount never ran is never unmounted', async () => {
  const unmounts = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    database: fakeDatabase({ switchboard: { enabled: { quiet: false } } }),
    uiPluginFiles: {
      'quiet.mjs': uiPluginModule({
        id: 'quiet',
        onMount: function mountNothing () {},
        onUnmount: function recordUnmount () { unmounts.push('quiet') }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)

  switchboard.stop()
  assert.equal(switchboard.state.phase, 'idle')
  assert.deepEqual(unmounts, [])
})

test('onMount and onUnmount run on the file\'s own export, so state kept on this reaches onUnmount', async () => {
  const unmountedTimers = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'timer.mjs': uiPluginModule({
        id: 'timer',
        onMount: function keepTimerOnThis () { this.timer = 'camera-poll' },
        onUnmount: function clearTimerFromThis () { unmountedTimers.push(this.timer) }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)

  assert.equal(switchboard.state.uiPlugins[0].status, 'running')
  switchboard.stop()
  assert.deepEqual(unmountedTimers, ['camera-poll'])
})

test('a file that exports only the old setup still runs on its own export, and the stop function setup returned runs on unmount', async () => {
  const mountedApis = []
  const stoppedTimers = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'old.mjs': oldUiPluginModule({
        id: 'old',
        setup: function startTimerOnThis (api) {
          mountedApis.push(api)
          this.timer = 'camera-poll'
          return function stopTimerOnThis () { stoppedTimers.push(this.timer) }
        }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)

  assert.equal(switchboard.state.uiPlugins[0].status, 'running')
  assert.equal(typeof mountedApis[0].gcode, 'function', 'setup gets the same api as onMount')
  switchboard.stop()
  assert.deepEqual(stoppedTimers, ['camera-poll'])
})

test('an old setup that returns no stop function is unmounted without error', async () => {
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: { 'old.mjs': oldUiPluginModule({ id: 'old', setup: async function mountOnly () {} }) }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)

  assert.equal(switchboard.state.uiPlugins[0].status, 'running')
  switchboard.stop()
  assert.equal(switchboard.state.phase, 'idle')
})

test('each mount of an old setup file gets its own stop function, called once', async () => {
  const mountNumbers = []
  const stoppedMounts = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'old.mjs': oldUiPluginModule({
        id: 'old',
        setup: function numberedSetup () {
          const mountNumber = mountNumbers.length + 1
          mountNumbers.push(mountNumber)
          return stoppedMounts.push.bind(stoppedMounts, mountNumber)
        }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)
  switchboard.stop()
  await switchboard.start(PRINTER_URL)
  switchboard.stop()

  assert.deepEqual(stoppedMounts, [1, 2])
})

test('an old setup file that already exports onUnmount runs it after the stop function', async () => {
  const unmountSteps = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'half-moved.mjs': oldUiPluginModule({
        id: 'half-moved',
        setup: function returnStop () { return unmountSteps.push.bind(unmountSteps, 'stop') },
        onUnmount: function recordUnmount () { unmountSteps.push('onUnmount') }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)
  switchboard.stop()
  await nextTurn()

  assert.deepEqual(unmountSteps, ['stop', 'onUnmount'])
})

const WAIT_LIMIT_MS = 10_000

test('a function onMount returns runs once on unmount, before onUnmount', async () => {
  const unmountSteps = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'poller.mjs': uiPluginModule({
        id: 'poller',
        onMount: function returnStop () { return function stopPolling () { unmountSteps.push('stop') } },
        onUnmount: function recordUnmount () { unmountSteps.push('onUnmount') }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)
  switchboard.stop()
  await nextTurn()

  assert.deepEqual(unmountSteps, ['stop', 'onUnmount'])
})

test('the next load mounts only after an async onUnmount has ended', async () => {
  const gate = {}
  const lifeSteps = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'slow-unmount.mjs': uiPluginModule({
        id: 'slow-unmount',
        onMount: function recordMount () { lifeSteps.push('mount') },
        onUnmount: async function waitThenRecord () {
          await new Promise(resolve => { gate.open = resolve })
          lifeSteps.push('unmount')
        }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)
  switchboard.stop()
  const restarting = switchboard.start(PRINTER_URL)
  await nextTurn()
  await nextTurn()

  assert.deepEqual(lifeSteps, ['mount'], 'not while the last onUnmount still runs')
  gate.open()
  await restarting
  assert.deepEqual(lifeSteps, ['mount', 'unmount', 'mount'])
})

test('an onMount that never ends holds the next UI plugins off for the wait limit only', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const warnings = context.mock.method(console, 'warn', function keepQuiet () {})
  const mounts = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'a-hung.mjs': uiPluginModule({ id: 'hung', onMount: function neverEnd () { return new Promise(function waitForever () {}) } }),
      'b-next.mjs': uiPluginModule({ id: 'next', onMount: function recordMount () { mounts.push('next') } })
    }
  })
  const switchboard = createSwitchboard(host)
  const starting = switchboard.start(PRINTER_URL)
  await nextTurn()

  assert.deepEqual(mounts, [], 'not before the wait limit')
  context.mock.timers.tick(WAIT_LIMIT_MS)
  await starting
  assert.deepEqual(mounts, ['next'])
  assert.equal(warnings.mock.callCount(), 1)
})

test('an onMount that ends past the wait limit, after its UI plugin left, still gets its onUnmount', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  context.mock.method(console, 'warn', function keepQuiet () {})
  const gate = {}
  const unmounts = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'late.mjs': uiPluginModule({
        id: 'late',
        onMount: async function waitForGate () { await new Promise(resolve => { gate.open = resolve }) },
        onUnmount: function recordUnmount () { unmounts.push('late') }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  const starting = switchboard.start(PRINTER_URL)
  await nextTurn()
  context.mock.timers.tick(WAIT_LIMIT_MS)
  await starting
  switchboard.stop()

  assert.deepEqual(unmounts, [], 'not while its onMount still runs')
  gate.open()
  await nextTurn()
  assert.deepEqual(unmounts, ['late'])
})

function manyTurns (turnCount) {
  if (turnCount === 0) return Promise.resolve()
  return nextTurn().then(() => manyTurns(turnCount - 1))
}

test('an onUnmount that never ends holds off only the next load, not every later switch', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const warnings = context.mock.method(console, 'warn', function keepQuiet () {})
  const lifeSteps = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'hangs-once.mjs': uiPluginModule({
        id: 'hangs-once',
        onMount: function recordMount () { lifeSteps.push('mount') },
        onUnmount: function hangTheFirstTime () {
          lifeSteps.push('unmount')
          if (lifeSteps.length === 2) return new Promise(function waitForever () {})
        }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)
  switchboard.stop()
  const secondLoad = switchboard.start(PRINTER_URL)
  await manyTurns(20)

  assert.deepEqual(lifeSteps, ['mount', 'unmount'], 'not before the wait limit')
  context.mock.timers.tick(WAIT_LIMIT_MS)
  await secondLoad
  assert.equal(warnings.mock.callCount(), 1)
  switchboard.stop()
  const thirdLoad = switchboard.start(PRINTER_URL)
  const outcome = await Promise.race([thirdLoad.then(() => 'mounted'), manyTurns(20).then(() => 'still waiting')])
  assert.equal(outcome, 'mounted')
  assert.deepEqual(lifeSteps, ['mount', 'unmount', 'mount', 'unmount', 'mount'])
})

test('a switch while an onMount still runs mounts the next UI plugins only after that onMount and its onUnmount ended', async () => {
  const gate = {}
  const lifeSteps = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'slow-mount.mjs': uiPluginModule({
        id: 'slow-mount',
        onMount: async function waitTheFirstTime () {
          if (gate.open === undefined) await new Promise(resolve => { gate.open = resolve })
          lifeSteps.push('mount')
        },
        onUnmount: function recordUnmount () { lifeSteps.push('unmount') }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  const firstLoad = switchboard.start(PRINTER_URL)
  await manyTurns(20)
  switchboard.stop()
  const secondLoad = switchboard.start(PRINTER_URL)
  await manyTurns(20)

  assert.deepEqual(lifeSteps, [], 'not while the first onMount still runs')
  gate.open()
  await Promise.all([firstLoad, secondLoad])
  assert.deepEqual(lifeSteps, ['mount', 'unmount', 'mount'])
})

test('a stop function that never ends holds onUnmount off for the wait limit only', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  context.mock.method(console, 'warn', function keepQuiet () {})
  const unmounts = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'stuck-stop.mjs': uiPluginModule({
        id: 'stuck-stop',
        onMount: function returnStuckStop () { return function neverStop () { return new Promise(function waitForever () {}) } },
        onUnmount: function recordUnmount () { unmounts.push('stuck-stop') }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)
  switchboard.stop()
  await manyTurns(20)

  assert.deepEqual(unmounts, [], 'not before the wait limit')
  context.mock.timers.tick(WAIT_LIMIT_MS)
  await manyTurns(20)
  assert.deepEqual(unmounts, ['stuck-stop'])
})

test('an onUnmount that starts when a late onMount ends gets its own wait before the next UI plugins mount', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const gates = {}
  const lifeSteps = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'late-mount.mjs': uiPluginModule({
        id: 'late-mount',
        onMount: async function waitTheFirstTime () {
          if (gates.mount === undefined) await new Promise(resolve => { gates.mount = resolve })
          lifeSteps.push('mount')
        },
        onUnmount: async function waitThenRecord () {
          await new Promise(resolve => { gates.unmount = resolve })
          lifeSteps.push('unmount')
        }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  const firstLoad = switchboard.start(PRINTER_URL)
  await manyTurns(20)
  switchboard.stop()
  const secondLoad = switchboard.start(PRINTER_URL)
  await manyTurns(20)
  context.mock.timers.tick(WAIT_LIMIT_MS - 2_000)
  gates.mount()
  await manyTurns(20)
  context.mock.timers.tick(2_000)
  await manyTurns(20)

  assert.deepEqual(lifeSteps, ['mount'], 'not while the late onUnmount still runs')
  gates.unmount()
  await Promise.all([firstLoad, secondLoad])
  assert.deepEqual(lifeSteps, ['mount', 'unmount', 'mount'])
})

test('a slow stop function does not use up the wait of the onUnmount after it', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const gates = {}
  const lifeSteps = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'slow-stop.mjs': uiPluginModule({
        id: 'slow-stop',
        onMount: function returnSlowStop () {
          lifeSteps.push('mount')
          return function slowStop () { return new Promise(resolve => { gates.stop = resolve }) }
        },
        onUnmount: async function waitThenRecord () {
          await new Promise(resolve => { gates.unmount = resolve })
          lifeSteps.push('unmount')
        }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)
  switchboard.stop()
  const secondLoad = switchboard.start(PRINTER_URL)
  await manyTurns(20)
  context.mock.timers.tick(WAIT_LIMIT_MS - 4_000)
  gates.stop()
  await manyTurns(20)
  context.mock.timers.tick(4_000)
  await manyTurns(20)

  assert.deepEqual(lifeSteps, ['mount'], 'not while onUnmount still runs')
  gates.unmount()
  await secondLoad
  assert.deepEqual(lifeSteps, ['mount', 'unmount', 'mount'])
})

test('a mount that breaks Switchboard itself does not keep the UI plugins of later loads off the page', async (context) => {
  context.mock.method(console, 'error', function keepQuiet () {})
  const mounts = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'odd-failure.mjs': uiPluginModule({
        id: 'odd-failure',
        onMount: function failOnce () {
          mounts.push('odd-failure')
          if (mounts.length === 1) throw Object.create(null)
        }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  await assert.rejects(switchboard.start(PRINTER_URL))
  switchboard.stop()
  await switchboard.start(PRINTER_URL)

  assert.deepEqual(mounts, ['odd-failure', 'odd-failure'])
})

test('the stop function of a UI plugin that fails after its onMount ended runs before its onUnmount', async () => {
  const unmountSteps = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'toolhead.mjs': uiPluginModule({
        id: 'toolhead-extra',
        onMount: function patchThenReturnStop (api) {
          api.patchTile('toolhead', brokenPatch)
          return function stopToolhead () { unmountSteps.push('stop') }
        },
        onUnmount: function recordUnmount () { unmountSteps.push('onUnmount') }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)
  drawToolhead(host)
  await nextTurn()

  assert.deepEqual(unmountSteps, ['stop', 'onUnmount'])
})

test('the stop function of a UI plugin that left while its onMount still ran runs before its onUnmount', async () => {
  const gate = {}
  const unmountSteps = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'slow.mjs': uiPluginModule({
        id: 'slow',
        onMount: async function waitThenReturnStop () {
          await new Promise(resolve => { gate.open = resolve })
          return function stopSlow () { unmountSteps.push('stop') }
        },
        onUnmount: function recordUnmount () { unmountSteps.push('onUnmount') }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  const starting = switchboard.start(PRINTER_URL)
  await manyTurns(20)
  switchboard.stop()
  gate.open()
  await starting
  await nextTurn()

  assert.deepEqual(unmountSteps, ['stop', 'onUnmount'])
})
