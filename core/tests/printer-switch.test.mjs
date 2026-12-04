// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// After a printer switch the page must show what a direct connection to the new printer shows:
// nothing of the old printer's ui-plugins is left, and the new printer's come from that printer.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSwitchboard, fluiddAdapter, registeredTileIds, resolveTile } from '../index.mjs'
import { UI_PLUGIN_FOLDER } from '../loader.mjs'
import { PRINTER_URL, fakeDatabase, fakeHost, uiPluginModule } from './fake-host.mjs'

const FIRST_PRINTER_URL = PRINTER_URL
const SECOND_PRINTER_URL = 'http://second-printer.local:7125'
const ownToolhead = { name: 'OwnToolhead' }

// Each printer has its own ui-plugins and its own settings, and both have a file of the same name.
// The connection talks to whichever printer the UI is connected to now, like the UI's own socket.
function twoPrinters () {
  const journal = { mounts: [], unmounts: [], apis: {} }
  const databases = {
    [FIRST_PRINTER_URL]: fakeDatabase({ switchboard: { config: { camera: { fps: 30 } } } }),
    [SECOND_PRINTER_URL]: fakeDatabase({ switchboard: { config: { lamp: { color: 'red' } } } })
  }
  const connected = { printerUrl: FIRST_PRINTER_URL }
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'camera.mjs': recordedUiPlugin(journal, 'camera', addTileAndPatchToolhead),
      'common.mjs': recordedUiPlugin(journal, 'common', function addNothing () {})
    },
    filesByPrinter: {
      [SECOND_PRINTER_URL]: {
        'lamp.mjs': recordedUiPlugin(journal, 'lamp', function addLampTile (api) {
          api.addTile({ name: 'lamp', title: 'Lamp', component: {} })
        }),
        'common.mjs': recordedUiPlugin(journal, 'common', function addNothing () {})
      }
    },
    database: printerConnection(databases, connected),
    connected
  })
  return { host, databases, connected, journal, switchboard: createSwitchboard(host) }
}

function addTileAndPatchToolhead (api) {
  api.addTile({ name: 'camera', title: 'Camera', component: {} })
  api.patchTile('toolhead', component => ({ extends: component, name: 'CameraToolhead' }))
}

// The ui-plugin keeps its api, like a timer or a handler would, and has an onUnmount.
function recordedUiPlugin (journal, uiPluginId, addToPage) {
  return uiPluginModule({
    id: uiPluginId,
    onMount: function recordMount (api) {
      journal.mounts.push(uiPluginId)
      journal.apis[uiPluginId] = api
      addToPage(api)
    },
    onUnmount: function recordUnmount () { journal.unmounts.push(uiPluginId) }
  })
}

function printerConnection (databases, connected) {
  return {
    getItem: (...request) => databases[connected.printerUrl].getItem(...request),
    postItem: (...request) => databases[connected.printerUrl].postItem(...request),
    gcodeScript: script => databases[connected.printerUrl].gcodeScript(script)
  }
}

async function switchTo (printers, printerUrl) {
  printers.connected.printerUrl = printerUrl
  await printers.switchboard.start(printerUrl)
}

function requestsAfter (host, requestCount) {
  return host.requests.slice(requestCount)
}

// The files a load asked for in one way (listed, fetched or imported), in name order, since files
// load side by side.
function requestedFiles (requests, action) {
  return requests
    .filter(request => request.action === action)
    .map(request => request.file ?? request.path)
    .sort()
}

// The same host, with every download from the first printer waiting until the test opens the gate.
function holdFirstPrinterFiles (host) {
  const gate = {}
  const opened = new Promise(resolve => { gate.open = resolve })
  gate.reached = new Promise(resolve => { gate.arrive = resolve })
  const fetchFile = host.fetch
  return {
    gate,
    heldHost: {
      ...host,
      fetch: async function holdFirstPrinter (fileUrl, ...options) {
        if (!fileUrl.startsWith(FIRST_PRINTER_URL)) return fetchFile(fileUrl, ...options)
        gate.arrive()
        await opened
        return fetchFile(fileUrl, ...options)
      }
    }
  }
}

test('after a switch to another printer nothing of the first printer is left, and the new one\'s UI plugins come from its host', async () => {
  const printers = twoPrinters()
  const { host, switchboard, journal } = printers
  await switchboard.start(FIRST_PRINTER_URL)
  const requestCount = host.requests.length
  assert.deepEqual(registeredTileIds(host.registry), ['switchboard-camera-card'])
  assert.equal(resolveTile(host.registry, 'toolhead-card', { ToolheadCard: ownToolhead }).name, 'CameraToolhead')

  await switchTo(printers, SECOND_PRINTER_URL)

  assert.deepEqual(journal.unmounts, ['camera', 'common'], 'every UI plugin of the first printer is unmounted')
  assert.deepEqual(registeredTileIds(host.registry), ['switchboard-lamp-card'])
  assert.equal(resolveTile(host.registry, 'toolhead-card', { ToolheadCard: ownToolhead }), 'toolhead-card', 'the UI\'s own tile is back')
  assert.deepEqual(switchboard.state.uiPlugins.map(uiPlugin => [uiPlugin.id, uiPlugin.status]), [['common', 'running'], ['lamp', 'running']])
  assert.deepEqual(switchboard.state.settings.config, { lamp: { color: 'red' } })
  const secondPrinterRequests = requestsAfter(host, requestCount)
  assert.ok(secondPrinterRequests.every(request => request.printerUrl === SECOND_PRINTER_URL), 'everything comes from the second printer')
  assert.deepEqual(requestedFiles(secondPrinterRequests, 'list'), [UI_PLUGIN_FOLDER], 'the second printer\'s folder is listed')
  assert.deepEqual(requestedFiles(secondPrinterRequests, 'import'), ['common.mjs', 'lamp.mjs'], 'its own files run')
  assert.deepEqual(journal.mounts, ['camera', 'common', 'common', 'lamp'])
})

test('a UI plugin of the printer switched away from cannot reach the new printer, even with a same-named file there', async () => {
  const printers = twoPrinters()
  const { journal, databases } = printers
  await printers.switchboard.start(FIRST_PRINTER_URL)
  const firstApis = { ...journal.apis }

  await switchTo(printers, SECOND_PRINTER_URL)

  await assert.rejects(firstApis.camera.gcode('G28'), /has stopped/)
  await assert.rejects(firstApis.common.gcode('G28'), /has stopped/)
  await assert.rejects(firstApis.common.settings.set('speed', 1), /has stopped/)
  assert.throws(() => firstApis.camera.addTile({ name: 'late', title: 'Late', component: {} }), /has stopped/)
  assert.equal(firstApis.common.moonrakerUrl, null, 'it is not handed the new printer\'s address')
  assert.equal(journal.apis.common.moonrakerUrl, SECOND_PRINTER_URL)
  assert.deepEqual(databases[SECOND_PRINTER_URL].writes, [], 'nothing was sent to the second printer')
  await journal.apis.common.gcode('M115')
  assert.deepEqual(databases[SECOND_PRINTER_URL].writes, [{ gcode: 'M115' }], 'the second printer\'s own UI plugin still works')
})

test('a switch back to the first printer shows only its UI plugins again, its files read and run again', async () => {
  const printers = twoPrinters()
  const { host, switchboard, journal } = printers
  await switchboard.start(FIRST_PRINTER_URL)
  await switchTo(printers, SECOND_PRINTER_URL)
  const requestCount = host.requests.length

  await switchTo(printers, FIRST_PRINTER_URL)

  assert.deepEqual(journal.unmounts, ['camera', 'common', 'common', 'lamp'])
  assert.deepEqual(registeredTileIds(host.registry), ['switchboard-camera-card'])
  assert.deepEqual(switchboard.state.settings.config, { camera: { fps: 30 } })
  const secondVisitRequests = requestsAfter(host, requestCount)
  assert.ok(secondVisitRequests.every(request => request.printerUrl === FIRST_PRINTER_URL))
  assert.deepEqual(requestedFiles(secondVisitRequests, 'list'), [UI_PLUGIN_FOLDER], 'the first printer\'s folder is listed again')
  assert.deepEqual(requestedFiles(secondVisitRequests, 'fetch'), ['camera.mjs', 'common.mjs'], 'its files are read again')
  assert.deepEqual(requestedFiles(secondVisitRequests, 'import'), ['camera.mjs', 'common.mjs'], 'and run again')
  assert.deepEqual(journal.mounts, ['camera', 'common', 'common', 'lamp', 'camera', 'common'])
})

test('a reconnect to the same printer keeps its UI plugins running and runs no onMount again', async () => {
  const printers = twoPrinters()
  const { switchboard, journal } = printers
  await Promise.all([switchboard.start(FIRST_PRINTER_URL), switchboard.start(FIRST_PRINTER_URL)])
  await switchboard.start(FIRST_PRINTER_URL)
  assert.deepEqual(journal.mounts, ['camera', 'common'])
  assert.deepEqual(journal.unmounts, [])
})

test('a load the user switched away from while it ran is dropped', async () => {
  const printers = twoPrinters()
  const { host, journal } = printers
  const { gate, heldHost } = holdFirstPrinterFiles(host)
  const gatedBoard = createSwitchboard(heldHost)
  const firstLoad = gatedBoard.start(FIRST_PRINTER_URL)
  await gate.reached

  await switchTo({ ...printers, switchboard: gatedBoard }, SECOND_PRINTER_URL)
  gate.open()
  await firstLoad

  assert.deepEqual(journal.mounts, ['common', 'lamp'], 'no onMount of the first printer ran')
  assert.deepEqual(registeredTileIds(host.registry), ['switchboard-lamp-card'])
  assert.deepEqual(gatedBoard.state.uiPlugins.map(uiPlugin => uiPlugin.id), ['common', 'lamp'])
  assert.deepEqual(gatedBoard.state.settings.config, { lamp: { color: 'red' } }, 'the first printer\'s settings never land')
})

test('a UI plugin whose onMount still runs when the user switches is unmounted once, as its onMount ends', async () => {
  const gate = {}
  const mountStarted = new Promise(resolve => { gate.arrive = resolve })
  const unmounts = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'slow.mjs': uiPluginModule({
        id: 'slow',
        onMount: async function waitForSlowDevice () {
          gate.arrive()
          await new Promise(resolve => { gate.open = resolve })
        },
        onUnmount: function recordUnmount () { unmounts.push('slow') }
      })
    },
    filesByPrinter: { [SECOND_PRINTER_URL]: {} }
  })
  const switchboard = createSwitchboard(host)
  const firstLoad = switchboard.start(FIRST_PRINTER_URL)
  await mountStarted

  const secondLoad = switchTo({ switchboard, connected: host.connected }, SECOND_PRINTER_URL)
  assert.deepEqual(unmounts, [], 'not while its onMount still runs')
  gate.open()
  await Promise.all([firstLoad, secondLoad])
  assert.deepEqual(unmounts, ['slow'])
  assert.deepEqual(switchboard.state.uiPlugins, [])

  switchboard.stop()
  assert.deepEqual(unmounts, ['slow'], 'not again when the second printer is taken off the page')
})

test('stop takes every UI plugin off the page', async () => {
  const printers = twoPrinters()
  const { host, switchboard, journal } = printers
  await switchboard.start(FIRST_PRINTER_URL)

  switchboard.stop()

  assert.deepEqual(journal.unmounts, ['camera', 'common'])
  assert.deepEqual(registeredTileIds(host.registry), [])
  assert.equal(resolveTile(host.registry, 'toolhead-card', { ToolheadCard: ownToolhead }), 'toolhead-card')
  assert.equal(switchboard.state.phase, 'idle')
  assert.deepEqual(switchboard.state.uiPlugins, [])
  assert.deepEqual(switchboard.state.settings.config, {})
})

test('a settings save that ends after a switch leaves the new printer\'s settings as they are', async () => {
  const printers = twoPrinters()
  const { switchboard, journal, databases } = printers
  await switchboard.start(FIRST_PRINTER_URL)
  const gate = {}
  const firstDatabase = databases[FIRST_PRINTER_URL]
  const savePost = firstDatabase.postItem
  firstDatabase.postItem = async function holdSave (...request) {
    await new Promise(resolve => { gate.open = resolve })
    return savePost(...request)
  }
  const saving = journal.apis.camera.settings.set('fps', 60)
  await new Promise(resolve => setImmediate(resolve))

  await switchTo(printers, SECOND_PRINTER_URL)
  gate.open()
  await saving

  assert.deepEqual(switchboard.state.settings.config, { lamp: { color: 'red' } })
})

test('an onUnmount that still sends G-code after a switch is refused, and nothing reaches the new printer', async () => {
  const databases = { [FIRST_PRINTER_URL]: fakeDatabase(), [SECOND_PRINTER_URL]: fakeDatabase() }
  const connected = { printerUrl: FIRST_PRINTER_URL }
  const lampOffSends = []
  const kept = {}
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'lamp.mjs': uiPluginModule({
        id: 'lamp',
        onMount: function keepApi (api) { kept.api = api },
        onUnmount: function turnLampOff () { lampOffSends.push(kept.api.gcode('SET_LED LED=lamp WHITE=0')) }
      })
    },
    filesByPrinter: { [SECOND_PRINTER_URL]: {} },
    database: printerConnection(databases, connected),
    connected
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(FIRST_PRINTER_URL)

  await switchTo({ switchboard, connected }, SECOND_PRINTER_URL)

  await assert.rejects(lampOffSends[0], /has stopped/)
  assert.deepEqual(databases[SECOND_PRINTER_URL].writes, [])
})

// The UIs stop the ui-plugins as soon as the printer address changes, and start the new printer's only
// once its socket is ready, so anything still running for the old printer ends in between.
test('a load still running when the UI plugins are stopped is dropped before the next printer starts', async () => {
  const printers = twoPrinters()
  const { host, journal } = printers
  const { gate, heldHost } = holdFirstPrinterFiles(host)
  const gatedBoard = createSwitchboard(heldHost)
  const firstLoad = gatedBoard.start(FIRST_PRINTER_URL)
  await gate.reached

  gatedBoard.stop()
  gate.open()
  await firstLoad

  assert.deepEqual(journal.mounts, [], 'no onMount of the first printer ran')
  assert.deepEqual(gatedBoard.state.uiPlugins, [])
  assert.deepEqual(gatedBoard.state.settings.config, {})
  assert.equal(gatedBoard.state.phase, 'idle')
  await switchTo({ ...printers, switchboard: gatedBoard }, SECOND_PRINTER_URL)
  assert.deepEqual(journal.mounts, ['common', 'lamp'])
  assert.deepEqual(registeredTileIds(host.registry), ['switchboard-lamp-card'])
})

test('a settings save that ends after the UI plugins are stopped leaves the page as it is', async () => {
  const printers = twoPrinters()
  const { switchboard, journal, databases } = printers
  await switchboard.start(FIRST_PRINTER_URL)
  const gate = {}
  const firstDatabase = databases[FIRST_PRINTER_URL]
  const savePost = firstDatabase.postItem
  firstDatabase.postItem = async function holdSave (...request) {
    await new Promise(resolve => { gate.open = resolve })
    return savePost(...request)
  }
  const saving = journal.apis.camera.settings.set('fps', 60)
  await new Promise(resolve => setImmediate(resolve))

  switchboard.stop()
  gate.open()
  await saving

  assert.deepEqual(switchboard.state.settings.config, {})
  await switchTo(printers, SECOND_PRINTER_URL)
  assert.deepEqual(switchboard.state.settings.config, { lamp: { color: 'red' } })
})

test('a slow onMount that adds a tile after a switch is refused, and leaves no tile and no notice', async () => {
  const gate = {}
  const mountStarted = new Promise(resolve => { gate.arrive = resolve })
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'slow.mjs': uiPluginModule({
        id: 'slow',
        onMount: async function addTileWhenReady (api) {
          gate.arrive()
          await new Promise(resolve => { gate.open = resolve })
          api.addTile({ name: 'slow', title: 'Slow', component: {} })
        }
      })
    },
    filesByPrinter: { [SECOND_PRINTER_URL]: {} }
  })
  const switchboard = createSwitchboard(host)
  const firstLoad = switchboard.start(FIRST_PRINTER_URL)
  await mountStarted

  const secondLoad = switchTo({ switchboard, connected: host.connected }, SECOND_PRINTER_URL)
  gate.open()
  await Promise.all([firstLoad, secondLoad])

  assert.deepEqual(registeredTileIds(host.registry), [])
  assert.deepEqual(host.notices, [])
  assert.deepEqual(switchboard.state.uiPlugins, [])
})

test('after a switch, the new printer\'s UI plugins mount once the onError of a failed one is done', async () => {
  const gate = {}
  const onErrorStarted = new Promise(resolve => { gate.arrive = resolve })
  const mounts = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'toolhead.mjs': uiPluginModule({
        id: 'toolhead-extra',
        onMount: function patchToolhead (api) { api.patchTile('toolhead', throwBadPatch) },
        onError: function waitForCleanup () {
          gate.arrive()
          return new Promise(resolve => { gate.open = resolve })
        }
      })
    },
    filesByPrinter: {
      [SECOND_PRINTER_URL]: { 'lamp.mjs': uiPluginModule({ id: 'lamp', onMount: function recordMount () { mounts.push('lamp') } }) }
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(FIRST_PRINTER_URL)
  resolveTile(host.registry, 'toolhead-card', { ToolheadCard: ownToolhead })
  await onErrorStarted

  const secondLoad = switchTo({ switchboard, connected: host.connected }, SECOND_PRINTER_URL)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(mounts, [], 'not while the onError still runs')
  gate.open()
  await secondLoad
  assert.deepEqual(mounts, ['lamp'])
})

function throwBadPatch () {
  throw new Error('bad patch')
}
