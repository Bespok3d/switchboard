// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Every onMount that was called gets exactly one onUnmount, however the ui-plugin ends: taken off
// the page, failed later, failed while mounting, or thrown from onMount itself.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSwitchboard, fluiddAdapter, resolveTile } from '../index.mjs'
import { PRINTER_URL, fakeDatabase, fakeHost, uiPluginModule } from './fake-host.mjs'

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
