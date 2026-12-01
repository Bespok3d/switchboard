// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { containersToSave, createSwitchboard, dashboardContainers, fluiddAdapter, mainsailAdapter, panelTitle, panelsToSave, possiblePanelNames, registeredTileIds, resolveTile } from '../index.mjs'
import { uiTileName } from '../tile-map.mjs'
import { dropSnapIn, registerPatcher } from '../tiles.mjs'
import { PRINTER_URL, createElement, fakeDatabase, fakeHost, snapInModule } from './fake-host.mjs'

const UI_CASES = [
  { adapter: fluiddAdapter, tileId: 'switchboard-hello-card', toolheadName: 'toolhead-card', localKey: 'ToolheadCard' },
  { adapter: mainsailAdapter, tileId: 'switchboard-hello-panel', toolheadName: 'toolhead-control-panel', localKey: 'ToolheadControlPanel' }
]

const helloTile = { name: 'hello', title: 'Hello', component: { name: 'HelloContent' } }

function tileAddingSnapIn () {
  return snapInModule({ id: 'hello', setup: function addHelloTile (api) { api.addTile(helloTile) } })
}

function toolheadPatchingSnapIn (patcher) {
  return snapInModule({ id: 'toolhead-extra', setup: function patchToolhead (api) { api.patchTile('toolhead', patcher) } })
}

async function startedHost (adapter, snapInFiles) {
  const host = fakeHost({ adapter, snapInFiles })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)
  return { host, switchboard }
}

UI_CASES.forEach(function testUi ({ adapter, tileId, toolheadName, localKey }) {
  test(`${adapter.uiName}: a tile-adding snap-in puts its tile, framed, on the dashboard`, async () => {
    const { host } = await startedHost(adapter, { 'hello.mjs': tileAddingSnapIn() })

    assert.deepEqual(registeredTileIds(host.registry), [tileId])
    const tile = resolveTile(host.registry, tileId, {})
    const framed = tile.render(createElement)
    assert.equal(framed.tag, 'frame')
    assert.equal(framed.data.props.title, 'Hello')
    assert.equal(framed.children[0].tag, helloTile.component)
  })

  test(`${adapter.uiName}: a shared-tile-patching snap-in changes that UI's own tile`, async () => {
    const ownToolhead = { name: 'OwnToolhead' }
    const { host } = await startedHost(adapter, {
      'toolhead.mjs': toolheadPatchingSnapIn(component => ({ extends: component, name: 'PatchedToolhead' }))
    })

    assert.equal(uiTileName('toolhead', adapter.uiName), toolheadName)
    const patched = resolveTile(host.registry, toolheadName, { [localKey]: ownToolhead })
    assert.equal(patched.name, 'PatchedToolhead')
    assert.equal(patched.extends, ownToolhead)
    assert.equal(resolveTile(host.registry, toolheadName, { [localKey]: ownToolhead }), patched, 'the same component on every draw')
    assert.equal(resolveTile(host.registry, 'macros-card', {}), 'macros-card', 'other tiles are left to the UI')
  })

  test(`${adapter.uiName}: a patch that throws keeps the UI's own tile and stops its snap-in`, async () => {
    const ownToolhead = { name: 'OwnToolhead' }
    const { host, switchboard } = await startedHost(adapter, {
      'toolhead.mjs': toolheadPatchingSnapIn(function brokenPatch () { throw new Error('bad patch') })
    })

    assert.equal(resolveTile(host.registry, toolheadName, { [localKey]: ownToolhead }), ownToolhead)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(switchboard.state.snapIns[0].status, 'failed')
    assert.deepEqual(host.registry.state.patchers, [])
    assert.equal(host.notices.length, 1)
  })
})

test('a snap-in cannot add the same tile twice, and a bad tile name fails its setup', async () => {
  const { switchboard } = await startedHost(fluiddAdapter, {
    'a-twice.mjs': snapInModule({ id: 'twice', setup: function addTwice (api) { api.addTile(helloTile); api.addTile(helloTile) } }),
    'b-bad-name.mjs': snapInModule({ id: 'bad-name', setup: function addBadName (api) { api.addTile({ ...helloTile, name: 'Bad Name' }) } })
  })
  assert.deepEqual(switchboard.state.snapIns.map(snapIn => [snapIn.status, snapIn.problem]), [
    ['failed', 'The tile "hello" is already added by the snap-in twice.'],
    ['failed', 'addTile needs a name of lower-case words joined by dashes.']
  ])
})

test('patching an unknown shared tile fails the setup with the list of known tiles', async () => {
  const { switchboard } = await startedHost(fluiddAdapter, {
    'unknown.mjs': snapInModule({ id: 'unknown', setup: function patchUnknown (api) { api.patchTile('kitchen-sink', component => component) } })
  })
  assert.match(switchboard.state.snapIns[0].problem, /Unknown shared tile "kitchen-sink"\. Known tiles: status, toolhead/)
})

test('fluidd: a new tile joins the first column and a tile whose snap-in is gone is hidden', () => {
  const containers = [
    [{ id: 'printer-status-card', enabled: true, collapsed: false }],
    [{ id: 'switchboard-gone-card', enabled: true, collapsed: false }, { id: 'camera-card', enabled: true, collapsed: false }]
  ]
  assert.deepEqual(dashboardContainers(containers, ['switchboard-hello-card']), [
    [{ id: 'printer-status-card', enabled: true, collapsed: false }, { id: 'switchboard-hello-card', enabled: true, collapsed: false }],
    [{ id: 'camera-card', enabled: true, collapsed: false }]
  ])
  assert.deepEqual(dashboardContainers(dashboardContainers(containers, ['switchboard-hello-card']), ['switchboard-hello-card'])[0].length, 2,
    'a placed tile is not added again')
  assert.deepEqual(dashboardContainers([], ['switchboard-hello-card']), [[{ id: 'switchboard-hello-card', enabled: true, collapsed: false }]])
})

test('fluidd: a hidden tile keeps its column, and its collapsed and enabled flags, when the layout is saved', () => {
  const goneTile = { id: 'switchboard-gone-card', enabled: false, collapsed: true }
  const placed = [[{ id: 'printer-status-card', enabled: true, collapsed: false }], [goneTile, { id: 'camera-card', enabled: true, collapsed: false }]]
  const shown = dashboardContainers(placed, [])
  const draggedCamera = [[...shown[0], ...shown[1]], []]
  assert.deepEqual(containersToSave(draggedCamera, placed, []), [
    [{ id: 'printer-status-card', enabled: true, collapsed: false }, { id: 'camera-card', enabled: true, collapsed: false }],
    [goneTile]
  ])
})

test('fluidd: a hidden tile at the top of its column is still at the top after a save', () => {
  const goneTile = { id: 'switchboard-gone-card', enabled: true, collapsed: false }
  const camera = { id: 'camera-card', enabled: true, collapsed: false }
  const macros = { id: 'macros-card', enabled: true, collapsed: false }
  assert.deepEqual(containersToSave([[macros, camera]], [[goneTile, camera, macros]], []), [[goneTile, macros, camera]])
})

test('mainsail: a save keeps the stored panel of a snap-in that is not loaded, at its old place', async () => {
  const { host } = await startedHost(mainsailAdapter, { 'hello.mjs': tileAddingSnapIn() })
  const gonePanel = { name: 'switchboard-gone', visible: true }
  const helloPanel = { name: 'switchboard-hello', visible: true }
  const toolhead = { name: 'toolhead-control', visible: true }
  const removedUiPanel = { name: 'old-ui-panel', visible: true }
  const stored = [gonePanel, toolhead, removedUiPanel, helloPanel]
  assert.deepEqual(panelsToSave(host.registry, [helloPanel, toolhead], stored), [gonePanel, helloPanel, toolhead])
  assert.deepEqual(panelsToSave(host.registry, [toolhead], undefined), [toolhead])
})

test('mainsail: snap-in tiles are offered as panels with their own title', async () => {
  const { host } = await startedHost(mainsailAdapter, { 'hello.mjs': tileAddingSnapIn() })
  assert.deepEqual(possiblePanelNames(host.registry), ['switchboard-hello'])
  assert.equal(panelTitle(host.registry, 'switchboard-hello'), 'Hello')
  assert.equal(panelTitle(host.registry, 'toolhead-control'), undefined)
})

test('a snap-in that failed cannot add a tile afterwards', async () => {
  const gate = {}
  const host = fakeHost({
    adapter: fluiddAdapter,
    snapInFiles: {
      'late.mjs': snapInModule({
        id: 'late',
        setup: async function patchThenAddLate (api) {
          api.patchTile('toolhead', function brokenPatch () { throw new Error('bad patch') })
          await new Promise(resolve => { gate.resume = resolve })
          api.addTile(helloTile)
        }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  const starting = switchboard.start(PRINTER_URL)
  await new Promise(resolve => setImmediate(resolve))

  resolveTile(host.registry, 'toolhead-card', { ToolheadCard: { name: 'OwnToolhead' } })
  await new Promise(resolve => setImmediate(resolve))
  gate.resume()
  await starting

  assert.equal(switchboard.state.snapIns[0].status, 'failed')
  assert.equal(switchboard.state.snapIns[0].problem, 'bad patch', 'the first cause stays shown')
  assert.equal(host.notices.length, 1, 'the snap-in is failed only once')
  assert.deepEqual(host.registry.state.tiles, [])
})

test('a snap-in that failed cannot send G-code, save a setting or show a notice afterwards', async () => {
  const gate = {}
  const refusals = []
  const database = fakeDatabase()
  const host = fakeHost({
    adapter: fluiddAdapter,
    database,
    snapInFiles: {
      'late.mjs': snapInModule({
        id: 'late',
        settings: [{ key: 'speed', label: 'Speed', type: 'number', default: 1 }],
        setup: async function patchThenActLate (api) {
          api.patchTile('toolhead', function brokenPatch () { throw new Error('bad patch') })
          await new Promise(resolve => { gate.resume = resolve })
          refusals.push(await api.gcode('M106 S255').catch(error => error.message))
          refusals.push(await api.settings.set('speed', 2).catch(error => error.message))
          api.notify('still here')
        }
      })
    }
  })
  const switchboard = createSwitchboard(host)
  const starting = switchboard.start(PRINTER_URL)
  await new Promise(resolve => setImmediate(resolve))

  resolveTile(host.registry, 'toolhead-card', { ToolheadCard: { name: 'OwnToolhead' } })
  await new Promise(resolve => setImmediate(resolve))
  gate.resume()
  await starting

  assert.deepEqual(refusals, ['The snap-in late has stopped.', 'The snap-in late has stopped.'])
  assert.deepEqual(database.writes, [])
  assert.deepEqual(host.notices.map(notice => notice.kind), ['error'])
})

test('a patched tile stays the same component when another tile\'s patch goes away', async () => {
  const { host } = await startedHost(fluiddAdapter, {
    'toolhead.mjs': toolheadPatchingSnapIn(component => ({ extends: component, name: 'PatchedToolhead' }))
  })
  const ownTiles = { ToolheadCard: { name: 'OwnToolhead' } }
  registerPatcher(host.registry, { snapInId: 'other', componentName: 'macros-card', patcher: component => component, onFailure: () => {} })
  const before = resolveTile(host.registry, 'toolhead-card', ownTiles)
  dropSnapIn(host.registry, 'other')
  assert.equal(resolveTile(host.registry, 'toolhead-card', ownTiles), before)
})
