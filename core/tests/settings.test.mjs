// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSwitchboard, fluiddAdapter } from '../index.mjs'
import { configValue, normalizeSettings, readSettings, withPathValue } from '../settings-store.mjs'
import { PRINTER_URL, fakeDatabase, fakeHost, uiPluginModule } from './fake-host.mjs'

const brightnessSchema = [
  { key: 'brightness', label: 'Brightness', type: 'number', default: 50 },
  { key: 'mirrored', label: 'Mirror the image', type: 'boolean', default: false }
]

test('a UI plugin setting survives a page reload through the Moonraker database', async () => {
  const database = fakeDatabase()
  const seen = []
  const uiPluginFiles = {
    'lamp.mjs': uiPluginModule({
      id: 'lamp',
      settings: brightnessSchema,
      onMount: async function rememberBrightness (api) {
        seen.push(api.settings.get('brightness'))
        await api.settings.set('brightness', 80)
        seen.push(api.settings.get('brightness'))
      }
    })
  }

  await createSwitchboard(fakeHost({ adapter: fluiddAdapter, database, uiPluginFiles })).start(PRINTER_URL)
  await createSwitchboard(fakeHost({ adapter: fluiddAdapter, database, uiPluginFiles })).start(PRINTER_URL)

  assert.deepEqual(seen, [50, 80, 80, 80])
  assert.deepEqual(database.writes[0], { namespace: 'switchboard', key: 'config.lamp.brightness', value: 80 })
  assert.deepEqual(database.namespaces.switchboard, { config: { lamp: { brightness: 80 } } })
})

test('a UI plugin reads its default when nothing is saved, and cannot save under a bad key', async () => {
  const database = fakeDatabase()
  const results = {}
  await createSwitchboard(fakeHost({
    adapter: fluiddAdapter,
    database,
    uiPluginFiles: {
      'lamp.mjs': uiPluginModule({
        id: 'lamp',
        settings: brightnessSchema,
        onMount: async function readAndMisuse (api) {
          results.mirrored = api.settings.get('mirrored')
          results.unknown = api.settings.get('colour')
          results.badKey = await api.settings.set('a.b', 1).catch(error => error.message)
        }
      })
    }
  })).start(PRINTER_URL)

  assert.deepEqual(results, { mirrored: false, unknown: undefined, badKey: '"a.b" is not a valid setting name.' })
  assert.deepEqual(database.writes, [])
})

test('a printer that never saved switchboard settings reads as the empty document', async () => {
  assert.deepEqual(await readSettings(fakeDatabase()), { enabled: {}, picks: {}, config: {} })
})

test('a database error other than a missing namespace is not hidden', async () => {
  const failing = { getItem: async () => { throw { code: 503, message: 'Klippy not ready' } } }
  await assert.rejects(readSettings(failing), { code: 503 })
})

test('a damaged settings document is read as far as it makes sense', () => {
  assert.deepEqual(normalizeSettings({ enabled: { lamp: false }, picks: 'camera', config: [1] }),
    { enabled: { lamp: false }, picks: {}, config: {} })
  assert.deepEqual(normalizeSettings('nonsense'), { enabled: {}, picks: {}, config: {} })
})

test('a nested write keeps its neighbours, as Moonraker does', () => {
  const before = { config: { lamp: { brightness: 50 }, fan: { speed: 3 } } }
  assert.deepEqual(withPathValue(before, ['config', 'lamp', 'mirrored'], true),
    { config: { lamp: { brightness: 50, mirrored: true }, fan: { speed: 3 } } })
  assert.deepEqual(before.config.lamp, { brightness: 50 }, 'the old record is untouched')
})

test('a setting key that is also a built-in property name reads its own default', () => {
  const uiPlugin = { id: 'cam', settingsSchema: [{ key: 'toString', label: 'Label', type: 'string', default: 'cam' }] }
  assert.equal(configValue(normalizeSettings({ config: { cam: {} } }), uiPlugin, 'toString'), 'cam')
  assert.equal(configValue(normalizeSettings({}), uiPlugin, 'toString'), 'cam')
})
