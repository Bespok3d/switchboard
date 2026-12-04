// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// A ui-plugin works with what the UI itself has: its store, its socket, its parts by name, and an
// onError that tells it when it failed.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { componentsByFileName, createSwitchboard, fluiddAdapter, mainsailAdapter, resolveTile } from '../index.mjs'
import { PRINTER_URL, fakeHost, fakeSocket, fakeStore, uiPluginModule } from './fake-host.mjs'
import { WAIT_LIMIT_MS } from '../wait-limit.mjs'

// Vue.component and Vue.directive: with a name only they read, with a part they register.
function recordingVue (registered) {
  const assets = { component: { ...registered.components }, directive: { ...registered.directives } }
  return {
    assets,
    observable: state => state,
    component: (name, part) => registeredAsset(assets.component, name, part),
    directive: (name, part) => registeredAsset(assets.directive, name, part)
  }
}

function registeredAsset (assetsOfKind, name, part) {
  if (part === undefined) return assetsOfKind[name]
  assetsOfKind[name] = part
  return part
}

function mountedApiOf (adapter) {
  const kept = {}
  const host = fakeHost({
    adapter,
    uiPluginFiles: { 'probe.mjs': uiPluginModule({ id: 'probe', onMount: function keepApi (api) { kept.api = api } }) }
  })
  return createSwitchboard(host).start(PRINTER_URL).then(() => kept.api)
}

function brokenPatch () {
  throw new Error('bad patch')
}

function nextTurn () {
  return new Promise(resolve => setImmediate(resolve))
}

test('the api hands a UI plugin the UI it runs in, and that UI\'s own store and socket', async () => {
  const fluiddApi = await mountedApiOf(fluiddAdapter)
  const mainsailApi = await mountedApiOf(mainsailAdapter)

  assert.equal(fluiddApi.ui, 'fluidd')
  assert.equal(mainsailApi.ui, 'mainsail')
  assert.equal(fluiddApi.store, fakeStore)
  assert.equal(fluiddApi.socket, fakeSocket)
})

test('the parts the UI hands in are registered by name, and a name the UI already has keeps its own', () => {
  const ownButton = { name: 'OwnButton' }
  const vue = recordingVue({ components: { VBtn: ownButton }, directives: { Ripple: 'own-ripple' } })
  const host = {
    ...fakeHost({ adapter: fluiddAdapter }),
    vue,
    globalParts: {
      components: { VBtn: { name: 'VuetifyButton' }, VChip: { name: 'VChip' }, AppIcon: 'app-icon-loader' },
      directives: { Ripple: 'vuetify-ripple', ClickOutside: 'click-outside' }
    }
  }

  createSwitchboard(host)

  assert.deepEqual(vue.assets.component, { VBtn: ownButton, VChip: { name: 'VChip' }, AppIcon: 'app-icon-loader' })
  assert.deepEqual(vue.assets.directive, { Ripple: 'own-ripple', ClickOutside: 'click-outside' })
})

test('component files are named by their file name, and a name two files share is left out', () => {
  const componentsByPath = {
    '/src/components/ui/AppBtn.vue': 'app-btn',
    '/src/components/settings/MmuSettings.vue': 'settings-mmu',
    '/src/components/widgets/mmu/MmuSettings.vue': 'widget-mmu',
    '/src/components/layout/AppBar.vue': 'app-bar'
  }

  assert.deepEqual(componentsByFileName(componentsByPath), { AppBtn: 'app-btn', AppBar: 'app-bar' })
})

test('onError gets the error an onMount threw, before onUnmount, and the api already refuses its calls', async () => {
  const events = []
  const kept = {}
  const mountError = new Error('no camera found')
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'broken.mjs': uiPluginModule({
        id: 'broken',
        onMount: async function keepApiThenThrow (api) {
          kept.api = api
          throw mountError
        },
        onError: function recordError (error) {
          events.push({ step: 'onError', error })
          kept.sendFromError = assert.rejects(kept.api.gcode('M115'), /has stopped/)
        },
        onUnmount: function recordUnmount () { events.push({ step: 'onUnmount' }) }
      })
    }
  })

  await createSwitchboard(host).start(PRINTER_URL)

  assert.deepEqual(events, [{ step: 'onError', error: mountError }, { step: 'onUnmount' }])
  await kept.sendFromError
})

test('onError gets the error of a patch that failed while the dashboard drew', async () => {
  const errors = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'toolhead.mjs': uiPluginModule({
        id: 'toolhead-extra',
        onMount: function patchToolhead (api) { api.patchTile('toolhead', brokenPatch) },
        onError: function recordError (error) { errors.push(error.message) }
      })
    }
  })
  await createSwitchboard(host).start(PRINTER_URL)

  resolveTile(host.registry, 'toolhead-card', { ToolheadCard: { name: 'OwnToolhead' } })
  await nextTurn()

  assert.deepEqual(errors, ['bad patch'])
})

test('an onError that throws or rejects is only logged, and the UI plugin is still unmounted', async (context) => {
  const loggedErrors = context.mock.method(console, 'error', function keepQuiet () {})
  const unmounts = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'a-throws.mjs': uiPluginModule({
        id: 'throws-in-error',
        onMount: function failMount () { throw new Error('mount failed') },
        onError: function throwAgain () { throw new Error('onError threw') },
        onUnmount: function recordUnmount () { unmounts.push('throws-in-error') }
      }),
      'b-rejects.mjs': uiPluginModule({
        id: 'rejects-in-error',
        onMount: function failMount () { throw new Error('mount failed') },
        onError: async function rejectAgain () { throw new Error('onError rejected') },
        onUnmount: function recordUnmount () { unmounts.push('rejects-in-error') }
      })
    }
  })

  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)
  await nextTurn()

  assert.deepEqual(switchboard.state.uiPlugins.map(uiPlugin => uiPlugin.status), ['failed', 'failed'])
  assert.deepEqual(unmounts, ['throws-in-error', 'rejects-in-error'])
  const onErrorLogs = loggedErrors.mock.calls.map(call => call.arguments[1]?.message).filter(message => message?.startsWith('onError'))
  assert.deepEqual(onErrorLogs, ['onError threw', 'onError rejected'])
})

test('an async onError ends before onUnmount starts', async () => {
  const events = []
  const gate = {}
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'toolhead.mjs': uiPluginModule({
        id: 'toolhead-extra',
        onMount: function patchToolhead (api) { api.patchTile('toolhead', brokenPatch) },
        onError: function saveErrorState () {
          events.push('onError')
          return new Promise(resolve => { gate.open = resolve })
        },
        onUnmount: function recordUnmount () { events.push('onUnmount') }
      })
    }
  })
  await createSwitchboard(host).start(PRINTER_URL)
  resolveTile(host.registry, 'toolhead-card', { ToolheadCard: { name: 'OwnToolhead' } })
  await nextTurn()

  assert.deepEqual(events, ['onError'], 'not while its onError still runs')
  gate.open()
  await nextTurn()
  assert.deepEqual(events, ['onError', 'onUnmount'])
})

test('a patch that fails while onMount still runs gets its onError once that onMount ends', async () => {
  const events = []
  const gate = {}
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'toolhead.mjs': uiPluginModule({
        id: 'toolhead-extra',
        onMount: async function patchThenWait (api) {
          api.patchTile('toolhead', brokenPatch)
          await new Promise(resolve => { gate.open = resolve })
          events.push('onMount ended')
        },
        onError: function recordError (error) { events.push(`onError: ${error.message}`) },
        onUnmount: function recordUnmount () { events.push('onUnmount') }
      })
    }
  })
  const starting = createSwitchboard(host).start(PRINTER_URL)
  await nextTurn()
  resolveTile(host.registry, 'toolhead-card', { ToolheadCard: { name: 'OwnToolhead' } })
  await nextTurn()

  assert.deepEqual(events, [], 'not while its onMount still runs')
  gate.open()
  await starting
  await nextTurn()
  assert.deepEqual(events, ['onMount ended', 'onError: bad patch', 'onUnmount'])
})

test('an onError that never ends holds onUnmount for the wait limit only, with a warning', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const warnings = context.mock.method(console, 'warn', function keepQuiet () {})
  context.mock.method(console, 'error', function keepQuiet () {})
  const unmounts = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: {
      'hung.mjs': uiPluginModule({
        id: 'hung-error',
        onMount: function failMount () { throw new Error('mount failed') },
        onError: function neverEnd () { return new Promise(function waitForever () {}) },
        onUnmount: function recordUnmount () { unmounts.push('hung-error') }
      })
    }
  })
  await createSwitchboard(host).start(PRINTER_URL)
  await nextTurn()

  assert.deepEqual(unmounts, [], 'not before the wait limit')
  context.mock.timers.tick(WAIT_LIMIT_MS)
  await nextTurn()
  assert.deepEqual(unmounts, ['hung-error'])
  assert.match(warnings.mock.calls[0].arguments[0], /the onError of the UI plugin hung-error has not ended/)
})
