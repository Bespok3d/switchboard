// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSwitchboard, fluiddAdapter } from '../index.mjs'
import { PRINTER_URL, fakeDatabase, fakeHost, mountLog, uiPluginModule, withListFolder } from './fake-host.mjs'

test('UI plugins run one at a time in file name order', async () => {
  const log = mountLog()
  const gate = {}
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'c-third.mjs': uiPluginModule({ id: 'third', onMount: log.mountFor('third') }),
      'a-first.mjs': uiPluginModule({
        id: 'first',
        onMount: async function waitForGate () {
          log.ranIds.push('first')
          await new Promise(resolve => { gate.open = resolve })
        }
      }),
      'b-second.mjs': uiPluginModule({ id: 'second', onMount: log.mountFor('second') })
    }
  })
  const switchboard = createSwitchboard(host)
  const starting = switchboard.start(PRINTER_URL)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(log.ranIds, ['first'], 'the next onMount waits for the one before')

  gate.open()
  await starting
  assert.deepEqual(log.ranIds, ['first', 'second', 'third'])
  assert.equal(switchboard.state.phase, 'ready')
  assert.deepEqual(switchboard.state.uiPlugins.map(uiPlugin => uiPlugin.status), ['running', 'running', 'running'])
})

test('a UI plugin whose onMount throws is skipped and the others still load', async () => {
  const log = mountLog()
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'a-good.mjs': uiPluginModule({ id: 'good', onMount: log.mountFor('good') }),
      'b-broken.mjs': uiPluginModule({
        id: 'broken',
        onMount: function addTileThenThrow (api) {
          api.addTile({ name: 'half-built', title: 'Half built', component: {} })
          throw new Error('no camera found')
        }
      }),
      'c-after.mjs': uiPluginModule({ id: 'after', onMount: log.mountFor('after') })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)

  assert.deepEqual(log.ranIds, ['good', 'after'])
  const broken = switchboard.state.uiPlugins.find(uiPlugin => uiPlugin.id === 'broken')
  assert.equal(broken.status, 'failed')
  assert.equal(broken.problem, 'no camera found')
  assert.deepEqual(host.registry.state.tiles, [], 'the failed UI plugin leaves no tile behind')
  assert.match(host.notices[0].message, /no camera found/)
})

test('a file that fails to import or breaks the export rules is listed, and the others still load', async () => {
  const log = mountLog()
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'a-syntax.mjs': new SyntaxError('Unexpected token'),
      'b-no-mount.mjs': uiPluginModule({ id: 'no-mount' }),
      'c-old-setup.mjs': uiPluginModule({ id: 'old-setup', setup: log.mountFor('old-setup') }),
      'd-fine.mjs': uiPluginModule({ id: 'fine', onMount: log.mountFor('fine') })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)

  assert.deepEqual(log.ranIds, ['fine'])
  assert.deepEqual(switchboard.state.uiPlugins.map(uiPlugin => [uiPlugin.file, uiPlugin.status, uiPlugin.problem]), [
    ['a-syntax.mjs', 'invalid', 'It could not be loaded: Unexpected token'],
    ['b-no-mount.mjs', 'invalid', 'It has no onMount function.'],
    ['c-old-setup.mjs', 'invalid', 'It exports setup, which Switchboard no longer runs: rename it onMount, and move its stop function into onUnmount.'],
    ['d-fine.mjs', 'running', null]
  ])
})

test('a UI plugin switched off is listed but its onMount never runs', async () => {
  const log = mountLog()
  const database = fakeDatabase({ switchboard: { enabled: { quiet: false } } })
  const host = fakeHost({
    adapter: fluiddAdapter,
    database,
    uiPluginFiles: {
      'quiet.mjs': uiPluginModule({ id: 'quiet', onMount: log.mountFor('quiet') }),
      'loud.mjs': uiPluginModule({ id: 'loud', onMount: log.mountFor('loud') })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)

  assert.deepEqual(log.ranIds, ['loud'])
  assert.equal(switchboard.state.uiPlugins.find(uiPlugin => uiPlugin.id === 'quiet').status, 'off')
})

test('of two UI plugins with the same capability only the picked one runs', async () => {
  const log = mountLog()
  const database = fakeDatabase({ switchboard: { picks: { camera: 'webrtc-camera' } } })
  const host = fakeHost({
    adapter: fluiddAdapter,
    database,
    uiPluginFiles: {
      'a-mjpeg.mjs': uiPluginModule({ id: 'mjpeg-camera', capabilities: ['camera'], onMount: log.mountFor('mjpeg-camera') }),
      'b-webrtc.mjs': uiPluginModule({ id: 'webrtc-camera', capabilities: ['camera'], onMount: log.mountFor('webrtc-camera') })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)

  assert.deepEqual(log.ranIds, ['webrtc-camera'])
  const mjpeg = switchboard.state.uiPlugins.find(uiPlugin => uiPlugin.id === 'mjpeg-camera')
  assert.equal(mjpeg.status, 'not-picked')
  assert.equal(mjpeg.problem, 'camera')
})

test('a UI plugin built only for the other UI is not listed at all', async () => {
  const log = mountLog()
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: { 'mainsail-only.mjs': uiPluginModule({ id: 'mainsail-only', uis: ['mainsail'], onMount: log.mountFor('mainsail-only') }) }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)

  assert.deepEqual(log.ranIds, [])
  assert.deepEqual(switchboard.state.uiPlugins, [])
})

test('a missing UI plugin folder is no UI plugins, and a broken one fails the load without throwing', async () => {
  const emptyHost = fakeHost({ adapter: fluiddAdapter, connected: { printerUrl: 'http://no-folder.local:7125' } })
  const emptyBoard = createSwitchboard(emptyHost)
  await emptyBoard.start(PRINTER_URL)
  assert.equal(emptyBoard.state.phase, 'ready')
  assert.deepEqual(emptyBoard.state.uiPlugins, [])

  const brokenHost = withListFolder(fakeHost({ adapter: fluiddAdapter }), async () => { throw { code: 500, message: 'Internal Server Error' } })
  const brokenBoard = createSwitchboard(brokenHost)
  await brokenBoard.start(PRINTER_URL)
  assert.equal(brokenBoard.state.phase, 'failed')
  assert.match(brokenBoard.state.loadProblem, /Internal Server Error/)
  assert.equal(brokenHost.notices[0].kind, 'error')
})

test('a load that failed is tried again on the next start', async () => {
  const log = mountLog()
  const failures = [{ code: 500, message: 'Internal Server Error' }]
  const host = fakeHost({ adapter: fluiddAdapter, uiPluginFiles: { 'retry.mjs': uiPluginModule({ id: 'retry', onMount: log.mountFor('retry') }) } })
  const { listFolder } = host.connection
  const switchboard = createSwitchboard(withListFolder(host, async function failOnce (path) {
    if (failures.length > 0) throw failures.shift()
    return listFolder(path)
  }))

  await switchboard.start(PRINTER_URL)
  assert.equal(switchboard.state.phase, 'failed')
  await switchboard.start(PRINTER_URL)
  assert.equal(switchboard.state.phase, 'ready')
  assert.equal(switchboard.state.loadProblem, null)
  assert.deepEqual(log.ranIds, ['retry'])
})
