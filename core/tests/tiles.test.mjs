// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { containersToSave, createSwitchboard, dashboardContainers, fluiddAdapter, mainsailAdapter, panelTitle, panelsToSave, possiblePanelNames, registeredTileIds, resolveTile } from '../index.mjs'
import { uiTileName } from '../tile-map.mjs'
import { dropUiPlugin, registerPatcher } from '../tiles.mjs'
import { PRINTER_URL, createElement, fakeDatabase, fakeHost, uiPluginModule } from './fake-host.mjs'

const UI_CASES = [
  { adapter: fluiddAdapter, tileId: 'switchboard-hello-card', toolheadName: 'toolhead-card', localKey: 'ToolheadCard', titleSlot: 'menu' },
  { adapter: mainsailAdapter, tileId: 'switchboard-hello-panel', toolheadName: 'toolhead-control-panel', localKey: 'ToolheadControlPanel', titleSlot: 'buttons' }
]

const helloTile = { name: 'hello', title: 'Hello', component: { name: 'HelloContent' } }

function tileAddingUiPlugin () {
  return uiPluginModule({ id: 'hello', onMount: function addHelloTile (api) { api.addTile(helloTile) } })
}

function toolheadPatchingUiPlugin (patcher) {
  return uiPluginModule({ id: 'toolhead-extra', onMount: function patchToolhead (api) { api.patchTile('toolhead', patcher) } })
}

async function startedHost (adapter, uiPluginFiles) {
  const host = fakeHost({ adapter, uiPluginFiles })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)
  return { host, switchboard }
}

UI_CASES.forEach(function testUi ({ adapter, tileId, toolheadName, localKey, titleSlot }) {
  test(`${adapter.uiName}: a tile-adding UI plugin puts its tile, framed, on the dashboard`, async () => {
    const { host } = await startedHost(adapter, { 'hello.mjs': tileAddingUiPlugin() })

    assert.deepEqual(registeredTileIds(host.registry), [tileId])
    const tile = resolveTile(host.registry, tileId, {})
    const framed = tile.render(createElement)
    assert.equal(framed.tag, 'frame')
    assert.equal(framed.data.props.title, 'Hello')
    assert.equal(framed.children[0].tag, helloTile.component)
    assert.equal(framed.children.length, 1, 'no title actions unless the tile brings them')
  })

  test(`${adapter.uiName}: a tile's title actions go in the title bar of the UI's own frame`, async () => {
    const titleActions = { name: 'HelloActions' }
    const { host } = await startedHost(adapter, {
      'hello.mjs': uiPluginModule({ id: 'hello', onMount: function addTileWithActions (api) { api.addTile({ ...helloTile, titleActions }) } })
    })

    const framed = resolveTile(host.registry, tileId, {}).render(createElement)
    assert.equal(framed.children[0].tag, helloTile.component)
    assert.equal(framed.children[1].tag, titleActions)
    assert.equal(framed.children[1].data.slot, titleSlot)
  })

  test(`${adapter.uiName}: a shared-tile-patching UI plugin changes that UI's own tile`, async () => {
    const ownToolhead = { name: 'OwnToolhead' }
    const { host } = await startedHost(adapter, {
      'toolhead.mjs': toolheadPatchingUiPlugin(component => ({ extends: component, name: 'PatchedToolhead' }))
    })

    assert.equal(uiTileName('toolhead', adapter.uiName), toolheadName)
    const patched = resolveTile(host.registry, toolheadName, { [localKey]: ownToolhead })
    assert.equal(patched.name, 'PatchedToolhead')
    assert.equal(patched.extends, ownToolhead)
    assert.equal(resolveTile(host.registry, toolheadName, { [localKey]: ownToolhead }), patched, 'the same component on every draw')
    assert.equal(resolveTile(host.registry, 'macros-card', {}), 'macros-card', 'other tiles are left to the UI')
  })

  test(`${adapter.uiName}: a patch that throws keeps the UI's own tile and stops its UI plugin`, async () => {
    const ownToolhead = { name: 'OwnToolhead' }
    const { host, switchboard } = await startedHost(adapter, {
      'toolhead.mjs': toolheadPatchingUiPlugin(function brokenPatch () { throw new Error('bad patch') })
    })

    assert.equal(resolveTile(host.registry, toolheadName, { [localKey]: ownToolhead }), ownToolhead)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(switchboard.state.uiPlugins[0].status, 'failed')
    assert.deepEqual(host.registry.state.patchers, [])
    assert.equal(host.notices.length, 1)
  })
})

test('a UI plugin cannot add the same tile twice, and a bad tile name or title actions fail its onMount', async () => {
  const { switchboard } = await startedHost(fluiddAdapter, {
    'a-twice.mjs': uiPluginModule({ id: 'twice', onMount: function addTwice (api) { api.addTile(helloTile); api.addTile(helloTile) } }),
    'b-bad-name.mjs': uiPluginModule({ id: 'bad-name', onMount: function addBadName (api) { api.addTile({ ...helloTile, name: 'Bad Name' }) } }),
    'c-bad-actions.mjs': uiPluginModule({ id: 'bad-actions', onMount: function addBadActions (api) { api.addTile({ ...helloTile, name: 'bad-actions', titleActions: 'Clear' }) } })
  })
  assert.deepEqual(switchboard.state.uiPlugins.map(uiPlugin => [uiPlugin.status, uiPlugin.problem]), [
    ['failed', 'The tile "hello" is already added by the UI plugin twice.'],
    ['failed', 'addTile needs a name of lower-case words joined by dashes.'],
    ['failed', 'addTile "bad-actions" needs titleActions to be a component.']
  ])
})

test('patching an unknown shared tile fails the onMount with the list of known tiles', async () => {
  const { switchboard } = await startedHost(fluiddAdapter, {
    'unknown.mjs': uiPluginModule({ id: 'unknown', onMount: function patchUnknown (api) { api.patchTile('kitchen-sink', component => component) } })
  })
  assert.match(switchboard.state.uiPlugins[0].problem, /Unknown shared tile "kitchen-sink"\. Known tiles: status, toolhead/)
})

test('fluidd: a new tile joins the first column and a tile whose UI plugin is gone is hidden', () => {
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

test('mainsail: a save keeps the stored panel of a UI plugin that is not loaded, at its old place', async () => {
  const { host } = await startedHost(mainsailAdapter, { 'hello.mjs': tileAddingUiPlugin() })
  const gonePanel = { name: 'switchboard-gone', visible: true }
  const helloPanel = { name: 'switchboard-hello', visible: true }
  const toolhead = { name: 'toolhead-control', visible: true }
  const removedUiPanel = { name: 'old-ui-panel', visible: true }
  const stored = [gonePanel, toolhead, removedUiPanel, helloPanel]
  assert.deepEqual(panelsToSave(host.registry, [helloPanel, toolhead], stored), [gonePanel, helloPanel, toolhead])
  assert.deepEqual(panelsToSave(host.registry, [toolhead], undefined), [toolhead])
})

test('mainsail: UI plugin tiles are offered as panels with their own title', async () => {
  const { host } = await startedHost(mainsailAdapter, { 'hello.mjs': tileAddingUiPlugin() })
  assert.deepEqual(possiblePanelNames(host.registry), ['switchboard-hello'])
  assert.equal(panelTitle(host.registry, 'switchboard-hello'), 'Hello')
  assert.equal(panelTitle(host.registry, 'toolhead-control'), undefined)
})

test('a UI plugin that failed cannot add a tile afterwards', async () => {
  const gate = {}
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'late.mjs': uiPluginModule({
        id: 'late',
        onMount: async function patchThenAddLate (api) {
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

  assert.equal(switchboard.state.uiPlugins[0].status, 'failed')
  assert.equal(switchboard.state.uiPlugins[0].problem, 'bad patch', 'the first cause stays shown')
  assert.equal(host.notices.length, 1, 'the UI plugin is failed only once')
  assert.deepEqual(host.registry.state.tiles, [])
})

test('a UI plugin that failed cannot send G-code, save a setting or show a notice afterwards', async () => {
  const gate = {}
  const refusals = []
  const database = fakeDatabase()
  const host = fakeHost({
    adapter: fluiddAdapter,
    database,
    uiPluginFiles: {
      'late.mjs': uiPluginModule({
        id: 'late',
        settings: [{ key: 'speed', label: 'Speed', type: 'number', default: 1 }],
        onMount: async function patchThenActLate (api) {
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

  assert.deepEqual(refusals, ['The UI plugin late has stopped.', 'The UI plugin late has stopped.'])
  assert.deepEqual(database.writes, [])
  assert.deepEqual(host.notices.map(notice => notice.kind), ['error'])
})

test('a patched tile stays the same component when another tile\'s patch goes away', async () => {
  const { host } = await startedHost(fluiddAdapter, {
    'toolhead.mjs': toolheadPatchingUiPlugin(component => ({ extends: component, name: 'PatchedToolhead' }))
  })
  const ownTiles = { ToolheadCard: { name: 'OwnToolhead' } }
  registerPatcher(host.registry, { uiPluginId: 'other', componentName: 'macros-card', patcher: component => component, onFailure: () => {} })
  const before = resolveTile(host.registry, 'toolhead-card', ownTiles)
  dropUiPlugin(host.registry, 'other')
  assert.equal(resolveTile(host.registry, 'toolhead-card', ownTiles), before)
})
