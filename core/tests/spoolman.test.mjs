// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// api.spoolman, api.laneSpoolDialog and api.toolSpoolDialog read and drive each UI's own Spoolman
// parts, the way the UI's own AFC lane and Spoolman part do, and refuse to reach the printer once the
// ui-plugin stops.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSwitchboard, fluiddAdapter, mainsailAdapter } from '../index.mjs'
import { PRINTER_URL, createElement, fakeDatabase, fakeHost, uiPluginModule } from './fake-host.mjs'

const LANE = 'lane1'
const LANE_SPOOL_ID = 7
const SPOOLS = Object.freeze([{ id: 7, filament: { name: 'PLA Black' } }, { id: 9, filament: { name: 'PETG Red' } }])

function fluiddStore ({ components = ['spoolman'], spoolmanUrl } = {}) {
  const store = {
    commits: [],
    dispatches: [],
    state: { spoolman: { spools: SPOOLS, dialog: { show: false } } },
    getters: {
      'server/componentSupport': component => components.includes(component),
      'spoolman/getSpoolmanUrl': spoolmanUrl
    }
  }
  return Object.assign(store, {
    commit: function commitMutation (mutation, payload) {
      store.commits.push([mutation, payload])
      if (mutation === 'spoolman/setDialogState') store.state.spoolman.dialog = payload
    },
    dispatch: async function dispatchAction (action) { store.dispatches.push(action) }
  })
}

function mainsailStore ({ components = ['spoolman'], configuredServer = 'http://localhost:7912', socketHost = 'printer.local' } = {}) {
  const store = {
    dispatches: [],
    state: {
      server: { components, spoolman: { spools: SPOOLS }, config: { config: { spoolman: { server: configuredServer } } } },
      socket: { hostname: socketHost }
    }
  }
  return Object.assign(store, {
    dispatch: async function dispatchAction (action) { store.dispatches.push(action) }
  })
}

// The api handed to one ui-plugin, its host and its Switchboard, for a test to stop.
async function mountedApi ({ adapter, store, database = fakeDatabase() }) {
  const kept = {}
  const host = fakeHost({
    adapter,
    store,
    database,
    printer: { [`AFC_lane ${LANE}`]: { spool_id: LANE_SPOOL_ID } },
    uiPluginFiles: {
      'spools.mjs': uiPluginModule({ id: 'spools', onMount: function keepApi (api) { kept.api = api } })
    }
  })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)
  return { api: kept.api, host, switchboard }
}

// A Vue instance of the lane dialog, enough to run its options: `answerPicker` plays Fluidd's
// spool picker closing with an answer.
function openedLaneDialog (component, store) {
  const emitted = []
  const watchers = []
  const laneDialog = {
    ...component.data(),
    lane: LANE,
    value: false,
    $options: component,
    $emit: (eventName, eventValue) => emitted.push([eventName, eventValue]),
    $watch: (watched, handler) => watchers.push({ watched, handler })
  }
  component.created.call(laneDialog)
  laneDialog.value = true
  component.watch.value.handler.call(laneDialog, true)
  function answerPicker (pickerDialog) {
    store.state.spoolman.dialog = pickerDialog
    watchers.forEach(watcher => watcher.handler(watcher.watched()))
  }
  return { laneDialog, emitted, answerPicker }
}

function sentGcode (database) {
  return database.writes.filter(write => write.gcode).map(write => write.gcode)
}

function nextTurn () {
  return new Promise(resolve => setImmediate(resolve))
}

test('Fluidd: installed, address and spools come from Fluidd\'s store, and refresh runs its own action', async () => {
  const store = fluiddStore({ spoolmanUrl: 'http://printer.local:7912/' })
  const { api } = await mountedApi({ adapter: fluiddAdapter, store })

  assert.equal(api.spoolman.installed, true)
  assert.equal(api.spoolman.address, 'http://printer.local:7912/')
  assert.deepEqual(api.spoolman.spools, SPOOLS)
  await api.spoolman.refresh()
  assert.deepEqual(store.dispatches, ['spoolman/init'])
})

test('Fluidd: without Spoolman, installed is false and the address is undefined', async () => {
  const { api } = await mountedApi({ adapter: fluiddAdapter, store: fluiddStore({ components: [] }) })

  assert.equal(api.spoolman.installed, false)
  assert.equal(api.spoolman.address, undefined)
})

test('Mainsail: installed, address and spools come from Mainsail\'s store, and refresh runs its own action', async () => {
  const store = mainsailStore()
  const { api } = await mountedApi({ adapter: mainsailAdapter, store })

  assert.equal(api.spoolman.installed, true)
  assert.equal(api.spoolman.address, 'http://printer.local:7912/', 'Moonraker\'s own host becomes the socket\'s host')
  assert.deepEqual(api.spoolman.spools, SPOOLS)
  await api.spoolman.refresh()
  assert.deepEqual(store.dispatches, ['server/spoolman/refreshSpools'])
})

test('Mainsail: an address on another host is kept, and a missing or broken one is undefined', async () => {
  const addressFor = async configuredServer => (await mountedApi({ adapter: mainsailAdapter, store: mainsailStore({ configuredServer }) })).api.spoolman.address

  assert.equal(await addressFor('http://spoolman.lan:7912/'), 'http://spoolman.lan:7912/')
  assert.equal(await addressFor('http://127.0.0.1:7912'), 'http://printer.local:7912/')
  assert.equal(await addressFor(null), undefined)
  assert.equal(await addressFor('not an address'), undefined)
})

test('refresh is refused once the ui-plugin stops', async () => {
  const store = fluiddStore()
  const { api, switchboard } = await mountedApi({ adapter: fluiddAdapter, store })
  switchboard.stop()

  await assert.rejects(api.spoolman.refresh(), /has stopped/)
  assert.deepEqual(store.dispatches, [])
})

test('Fluidd lane dialog: opens Fluidd\'s spool picker like its own AFC lane, and sends the spool picked', async () => {
  const store = fluiddStore()
  const database = fakeDatabase()
  const { api } = await mountedApi({ adapter: fluiddAdapter, store, database })
  const { emitted, answerPicker } = openedLaneDialog(api.laneSpoolDialog, store)

  assert.deepEqual(store.commits, [['spoolman/setDialogState', {
    show: true, spoolSelectionOnly: true, selectedSpoolId: LANE_SPOOL_ID, allowManualEntry: true
  }]])
  answerPicker({ show: false, selectedSpoolId: 9 })
  await nextTurn()
  assert.deepEqual(emitted, [['input', false]])
  assert.deepEqual(sentGcode(database), [`SET_SPOOL_ID LANE=${LANE} SPOOL_ID=9`])
})

test('Fluidd lane dialog: the lane\'s own spool picked again sends nothing, and a cleared spool sends an empty id', async () => {
  const store = fluiddStore()
  const database = fakeDatabase()
  const { api } = await mountedApi({ adapter: fluiddAdapter, store, database })

  openedLaneDialog(api.laneSpoolDialog, store).answerPicker({ show: false, selectedSpoolId: LANE_SPOOL_ID })
  openedLaneDialog(api.laneSpoolDialog, store).answerPicker({ show: false, selectedSpoolId: undefined })
  await nextTurn()
  assert.deepEqual(sentGcode(database), [`SET_SPOOL_ID LANE=${LANE} SPOOL_ID=`])
})

test('Fluidd lane dialog: manual entry switches to the filament dialog, which closes the lane dialog', async () => {
  const store = fluiddStore()
  const database = fakeDatabase()
  const { api } = await mountedApi({ adapter: fluiddAdapter, store, database })
  const { laneDialog, emitted, answerPicker } = openedLaneDialog(api.laneSpoolDialog, store)

  answerPicker({ show: false, switchToManualEntry: true, allowManualEntry: true })
  assert.deepEqual(store.commits.at(-1), ['spoolman/setDialogState', { show: false, switchToManualEntry: false, allowManualEntry: false }])
  const filamentDialog = api.laneSpoolDialog.render.call(laneDialog, createElement)
  assert.equal(filamentDialog.tag, 'AfcUnitLaneFilamentDialog')
  assert.deepEqual(filamentDialog.data.props, { value: true, name: LANE })
  assert.deepEqual(emitted, [])

  filamentDialog.data.on.input(false)
  assert.deepEqual(emitted, [['input', false]])
  assert.deepEqual(sentGcode(database), [])
})

test('Fluidd lane dialog: without Spoolman it shows the filament dialog', async () => {
  const store = fluiddStore({ components: [] })
  const { api } = await mountedApi({ adapter: fluiddAdapter, store })
  const { laneDialog } = openedLaneDialog(api.laneSpoolDialog, store)

  assert.deepEqual(store.commits, [])
  assert.deepEqual(api.laneSpoolDialog.render.call(laneDialog, createElement).data.props, { value: true, name: LANE })
})

test('Fluidd lane dialog: a spool picked after the ui-plugin stopped never reaches the printer', async () => {
  const store = fluiddStore()
  const database = fakeDatabase()
  const { api, host, switchboard } = await mountedApi({ adapter: fluiddAdapter, store, database })
  const { answerPicker } = openedLaneDialog(api.laneSpoolDialog, store)
  switchboard.stop()

  answerPicker({ show: false, selectedSpoolId: 9 })
  await nextTurn()
  assert.deepEqual(sentGcode(database), [])
  assert.deepEqual(host.notices, [])
})

test('Fluidd lane dialog: a refused SET_SPOOL_ID is shown to the user', async () => {
  const store = fluiddStore()
  const database = Object.assign(fakeDatabase(), { gcodeScript: async () => { throw { message: 'Unknown lane' } } })
  const { api, host } = await mountedApi({ adapter: fluiddAdapter, store, database })

  openedLaneDialog(api.laneSpoolDialog, store).answerPicker({ show: false, selectedSpoolId: 9 })
  await nextTurn()
  assert.equal(host.notices.length, 1)
  assert.match(host.notices[0].message, /Unknown lane$/)
})

test('Mainsail lane dialog: draws Mainsail\'s own spool dialog for the lane, or its filament dialog without Spoolman', async () => {
  const drawnFor = async components => {
    const { api } = await mountedApi({ adapter: mainsailAdapter, store: mainsailStore({ components }) })
    const listeners = { input: () => undefined }
    const laneDialog = { lane: LANE, value: true, $options: api.laneSpoolDialog, $listeners: listeners }
    const drawn = api.laneSpoolDialog.render.call(laneDialog, createElement)
    assert.equal(drawn.data.on, listeners, 'the ui-plugin hears the dialog close')
    return [drawn.tag, drawn.data.props]
  }

  assert.deepEqual(await drawnFor(['spoolman']), ['SpoolmanChangeSpoolDialog', { value: true, afcLane: LANE }])
  assert.deepEqual(await drawnFor([]), ['AfcUnitLaneFilamentDialog', { value: true, name: LANE }])
})

const TOOL = 'T1'

// A Vue instance of the tool dialog, enough to run its options, shown at once: `closePicker` plays
// Fluidd's spool picker closing.
function openedToolDialog (component, store) {
  const emitted = []
  const watchers = []
  const toolDialog = {
    ...component.data?.(),
    tool: TOOL,
    value: true,
    $options: component,
    $emit: (eventName, eventValue) => emitted.push([eventName, eventValue]),
    $watch: (watched, handler) => watchers.push({ watched, handler })
  }
  component.created?.call(toolDialog)
  component.watch.value.handler.call(toolDialog, true)
  function closePicker () {
    store.state.spoolman.dialog = { show: false }
    watchers.forEach(watcher => watcher.handler(watcher.watched()))
  }
  return { toolDialog, emitted, closePicker }
}

test('Fluidd tool dialog: opens Fluidd\'s spool picker for the tool macro like its own Spoolman card, and closes with it', async () => {
  const store = fluiddStore()
  const database = fakeDatabase()
  const { api } = await mountedApi({ adapter: fluiddAdapter, store, database })
  const { emitted, closePicker } = openedToolDialog(api.toolSpoolDialog, store)

  assert.deepEqual(store.commits, [['spoolman/setDialogState', { show: true, targetMacro: TOOL }]])
  assert.deepEqual(emitted, [])
  closePicker()
  assert.deepEqual(emitted, [['input', false]])
  assert.deepEqual(sentGcode(database), [], 'Fluidd\'s picker sets the spool itself')
})

test('Fluidd tool dialog: without Spoolman it closes at once and opens nothing', async () => {
  const store = fluiddStore({ components: [] })
  const { api } = await mountedApi({ adapter: fluiddAdapter, store })
  const { emitted } = openedToolDialog(api.toolSpoolDialog, store)

  assert.deepEqual(store.commits, [])
  assert.deepEqual(emitted, [['input', false]])
})

test('Fluidd tool dialog: the tool dialog closes once, however often the picker state changes after', async () => {
  const store = fluiddStore()
  const { api } = await mountedApi({ adapter: fluiddAdapter, store })
  const { emitted, closePicker } = openedToolDialog(api.toolSpoolDialog, store)
  closePicker()
  closePicker()

  assert.deepEqual(emitted, [['input', false]])
})

test('Mainsail tool dialog: draws Mainsail\'s own spool dialog for the tool, or nothing and closes without Spoolman', async () => {
  const drawnFor = async components => {
    const store = mainsailStore({ components })
    const { api } = await mountedApi({ adapter: mainsailAdapter, store })
    const listeners = { input: () => undefined }
    const { toolDialog, emitted } = openedToolDialog(api.toolSpoolDialog, store)
    toolDialog.$listeners = listeners
    const drawn = api.toolSpoolDialog.render.call(toolDialog, createElement)
    if (drawn.tag) assert.equal(drawn.data.on, listeners, 'the ui-plugin hears the dialog close')
    return [drawn.tag, drawn.data?.props, emitted]
  }

  assert.deepEqual(await drawnFor(['spoolman']), ['SpoolmanChangeSpoolDialog', { value: true, tool: TOOL }, []])
  assert.deepEqual(await drawnFor([]), [undefined, undefined, [['input', false]]])
})
