// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSwitchboard, fluiddAdapter } from '../index.mjs'
import { fakeDatabase, fakeHost, setupLog, snapInModule } from './fake-host.mjs'

test('snap-ins run one at a time in file name order', async () => {
  const log = setupLog()
  const gate = {}
  const host = fakeHost({
    adapter: fluiddAdapter,
    snapInFiles: {
      'c-third.mjs': snapInModule({ id: 'third', setup: log.setupFor('third') }),
      'a-first.mjs': snapInModule({
        id: 'first',
        setup: async function waitForGate () {
          log.ranIds.push('first')
          await new Promise(resolve => { gate.open = resolve })
        }
      }),
      'b-second.mjs': snapInModule({ id: 'second', setup: log.setupFor('second') })
    }
  })
  const switchboard = createSwitchboard(host)
  const starting = switchboard.start()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(log.ranIds, ['first'], 'the next setup waits for the one before')

  gate.open()
  await starting
  assert.deepEqual(log.ranIds, ['first', 'second', 'third'])
  assert.equal(switchboard.state.phase, 'ready')
  assert.deepEqual(switchboard.state.snapIns.map(snapIn => snapIn.status), ['running', 'running', 'running'])
})

test('a snap-in whose setup throws is skipped and the others still load', async () => {
  const log = setupLog()
  const host = fakeHost({
    adapter: fluiddAdapter,
    snapInFiles: {
      'a-good.mjs': snapInModule({ id: 'good', setup: log.setupFor('good') }),
      'b-broken.mjs': snapInModule({
        id: 'broken',
        setup: function addTileThenThrow (api) {
          api.addTile({ name: 'half-built', title: 'Half built', component: {} })
          throw new Error('no camera found')
        }
      }),
      'c-after.mjs': snapInModule({ id: 'after', setup: log.setupFor('after') })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start()

  assert.deepEqual(log.ranIds, ['good', 'after'])
  const broken = switchboard.state.snapIns.find(snapIn => snapIn.id === 'broken')
  assert.equal(broken.status, 'failed')
  assert.equal(broken.problem, 'no camera found')
  assert.deepEqual(host.registry.state.tiles, [], 'the failed snap-in leaves no tile behind')
  assert.match(host.notices[0].message, /no camera found/)
})

test('a file that fails to import or breaks the export rules is listed, and the others still load', async () => {
  const log = setupLog()
  const host = fakeHost({
    adapter: fluiddAdapter,
    snapInFiles: {
      'a-syntax.mjs': new SyntaxError('Unexpected token'),
      'b-no-setup.mjs': snapInModule({ id: 'no-setup' }),
      'c-fine.mjs': snapInModule({ id: 'fine', setup: log.setupFor('fine') })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start()

  assert.deepEqual(log.ranIds, ['fine'])
  assert.deepEqual(switchboard.state.snapIns.map(snapIn => [snapIn.file, snapIn.status, snapIn.problem]), [
    ['a-syntax.mjs', 'invalid', 'It could not be loaded: Unexpected token'],
    ['b-no-setup.mjs', 'invalid', 'It has no setup function.'],
    ['c-fine.mjs', 'running', null]
  ])
})

test('a snap-in switched off is listed but its setup never runs', async () => {
  const log = setupLog()
  const database = fakeDatabase({ switchboard: { enabled: { quiet: false } } })
  const host = fakeHost({
    adapter: fluiddAdapter,
    database,
    snapInFiles: {
      'quiet.mjs': snapInModule({ id: 'quiet', setup: log.setupFor('quiet') }),
      'loud.mjs': snapInModule({ id: 'loud', setup: log.setupFor('loud') })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start()

  assert.deepEqual(log.ranIds, ['loud'])
  assert.equal(switchboard.state.snapIns.find(snapIn => snapIn.id === 'quiet').status, 'off')
})

test('of two snap-ins with the same capability only the picked one runs', async () => {
  const log = setupLog()
  const database = fakeDatabase({ switchboard: { picks: { camera: 'webrtc-camera' } } })
  const host = fakeHost({
    adapter: fluiddAdapter,
    database,
    snapInFiles: {
      'a-mjpeg.mjs': snapInModule({ id: 'mjpeg-camera', capabilities: ['camera'], setup: log.setupFor('mjpeg-camera') }),
      'b-webrtc.mjs': snapInModule({ id: 'webrtc-camera', capabilities: ['camera'], setup: log.setupFor('webrtc-camera') })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start()

  assert.deepEqual(log.ranIds, ['webrtc-camera'])
  const mjpeg = switchboard.state.snapIns.find(snapIn => snapIn.id === 'mjpeg-camera')
  assert.equal(mjpeg.status, 'not-picked')
  assert.equal(mjpeg.problem, 'camera')
})

test('a snap-in built only for the other UI is not listed at all', async () => {
  const log = setupLog()
  const host = fakeHost({
    adapter: fluiddAdapter,
    snapInFiles: { 'mainsail-only.mjs': snapInModule({ id: 'mainsail-only', uis: ['mainsail'], setup: log.setupFor('mainsail-only') }) }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start()

  assert.deepEqual(log.ranIds, [])
  assert.deepEqual(switchboard.state.snapIns, [])
})

test('a missing snap-in folder is no snap-ins, and a broken one fails the load without throwing', async () => {
  const emptyHost = { ...fakeHost({ adapter: fluiddAdapter }), fetch: async () => ({ status: 404, ok: false }) }
  const emptyBoard = createSwitchboard(emptyHost)
  await emptyBoard.start()
  assert.equal(emptyBoard.state.phase, 'ready')
  assert.deepEqual(emptyBoard.state.snapIns, [])

  const brokenHost = { ...fakeHost({ adapter: fluiddAdapter }), fetch: async () => ({ status: 500, ok: false }) }
  const brokenBoard = createSwitchboard(brokenHost)
  await brokenBoard.start()
  assert.equal(brokenBoard.state.phase, 'failed')
  assert.match(brokenBoard.state.loadProblem, /answered 500/)
  assert.equal(brokenHost.notices[0].kind, 'error')
})

test('the switchboard starts only once per page', async () => {
  const log = setupLog()
  const host = fakeHost({ adapter: fluiddAdapter, snapInFiles: { 'once.mjs': snapInModule({ id: 'once', setup: log.setupFor('once') }) } })
  const switchboard = createSwitchboard(host)
  await Promise.all([switchboard.start(), switchboard.start()])
  await switchboard.start()
  assert.deepEqual(log.ranIds, ['once'], 'neither a start during the load nor one after it runs the setups again')
})

test('a load that failed is tried again on the next start', async () => {
  const log = setupLog()
  const answers = [{ status: 500, ok: false }]
  const host = fakeHost({ adapter: fluiddAdapter, snapInFiles: { 'retry.mjs': snapInModule({ id: 'retry', setup: log.setupFor('retry') }) } })
  const listFolder = host.fetch
  const switchboard = createSwitchboard({ ...host, fetch: async (...request) => answers.shift() ?? listFolder(...request) })

  await switchboard.start()
  assert.equal(switchboard.state.phase, 'failed')
  await switchboard.start()
  assert.equal(switchboard.state.phase, 'ready')
  assert.equal(switchboard.state.loadProblem, null)
  assert.deepEqual(log.ranIds, ['retry'])
})
