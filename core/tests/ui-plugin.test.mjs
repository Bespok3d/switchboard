// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { describeUiPlugin, errorText, rejectDuplicateIds } from '../ui-plugin.mjs'
import { capabilityPicks, selectUiPlugins } from '../selection.mjs'
import { sharedTileNames, uiTileName } from '../tile-map.mjs'
import { UI_PLUGIN_FOLDER, importModules, listModuleFiles } from '../loader.mjs'
import { SWITCHBOARD_VERSION } from '../version.mjs'
import { PRINTER_URL, oldUiPluginModule, uiPluginModule } from './fake-host.mjs'

function noMount () {}

function listingConnection (files) {
  return { listFolder: async () => ({ dirs: [], files }) }
}

// Reads every file's text as its URL, and runs it as an empty module.
function recordingReader (requestToken) {
  const fetchedUrls = []
  const fetchOptions = []
  return {
    fetchedUrls,
    fetchOptions,
    connection: { requestToken: async () => requestToken },
    fetchFn: async function recordUrl (fileUrl, options) {
      fetchedUrls.push(fileUrl)
      fetchOptions.push(options)
      return { ok: true, status: 200, text: async () => fileUrl }
    },
    importFn: async () => ({})
  }
}

const [CURRENT_MAJOR, CURRENT_MINOR, CURRENT_PATCH] = SWITCHBOARD_VERSION.split(/[.-]/)
const NEXT_PATCH_VERSION = `${CURRENT_MAJOR}.${CURRENT_MINOR}.${Number(CURRENT_PATCH) + 1}`

function described (file, uiPlugin) {
  return describeUiPlugin({ file, module: uiPluginModule({ onMount: noMount, ...uiPlugin }) }, 'fluidd')
}

const UI_PLUGIN_PROBLEMS = [
  [{ id: 'Camera Tile' }, 'Its id must be lower-case words joined by dashes.'],
  [{ id: 'cam', capabilities: 'camera' }, 'Its capabilities must be a list of lower-case words joined by dashes.'],
  [{ id: 'cam', uis: 'fluidd' }, 'Its uis must be a list of UI names.'],
  [{ id: 'cam', onMount: 'run' }, 'It has no onMount function.'],
  [{ id: 'cam', onMount: undefined, setup: 'run' }, 'It has no onMount function.'],
  [{ id: 'cam', onUnmount: 'later' }, 'Its onUnmount must be a function.'],
  [{ id: 'cam', onError: 'log' }, 'Its onError must be a function.'],
  [{ id: 'cam', title: 7 }, 'Its title must be text.'],
  [{ id: 'cam', settings: [{ key: 'fps', label: 'FPS', type: 'number', default: '30' }] }, 'Its settings must be a list of { key, label, type, default } with unique keys.'],
  [{ id: 'cam', settings: [{ key: 'fps', label: 'FPS', type: 'number', default: 30 }, { key: 'fps', label: 'Again', type: 'number', default: 1 }] }, 'Its settings must be a list of { key, label, type, default } with unique keys.'],
  [{ id: 'cam', minSwitchboardVersion: '>=0.1.0' }, "Its minSwitchboardVersion must be a version like '0.1.0'."],
  [{ id: 'cam', minSwitchboardVersion: 1 }, "Its minSwitchboardVersion must be a version like '0.1.0'."],
  [{ id: 'cam', minSwitchboardVersion: '99.0.0' }, `It needs Switchboard 99.0.0 or newer. This UI has Switchboard ${SWITCHBOARD_VERSION}.`],
  [{ id: 'cam', minSwitchboardVersion: NEXT_PATCH_VERSION }, `It needs Switchboard ${NEXT_PATCH_VERSION} or newer. This UI has Switchboard ${SWITCHBOARD_VERSION}.`],
  [{ id: 'cam', minSwitchboardVersion: '99.0.0', settings: [{ key: 'mode', label: 'Mode', type: 'select', default: 'a' }] }, `It needs Switchboard 99.0.0 or newer. This UI has Switchboard ${SWITCHBOARD_VERSION}.`]
]

UI_PLUGIN_PROBLEMS.forEach(function testProblem ([uiPlugin, problem]) {
  test(`a UI plugin export is refused: ${problem} (${JSON.stringify(uiPlugin)})`, () => {
    const entry = described('cam.mjs', uiPlugin)
    assert.equal(entry.status, 'invalid')
    assert.equal(entry.problem, problem)
  })
})

test('a file without a default export is refused', () => {
  assert.equal(describeUiPlugin({ file: 'empty.mjs', module: {} }, 'fluidd').problem, 'It has no default export.')
})

function describedOld (uiPlugin) {
  return describeUiPlugin({ file: 'old.mjs', module: oldUiPluginModule(uiPlugin) }, 'fluidd')
}

test('a UI plugin that needs a newer Switchboard is refused only by the UI it is built for', () => {
  const mainsailOnly = { id: 'cam', uis: ['mainsail'], onMount: noMount, minSwitchboardVersion: '99.0.0' }
  assert.equal(describeUiPlugin({ file: 'cam.mjs', module: uiPluginModule(mainsailOnly) }, 'fluidd'), undefined)
})

test('an old setup file with a mistyped version is refused for its version', () => {
  const entry = describedOld({ id: 'cam', setup: noMount, minSwitchboardVersion: 'v0.1.0' })
  assert.equal(entry.problem, "Its minSwitchboardVersion must be a version like '0.1.0'.")
})

test('a UI plugin for the other UI that needs a newer Switchboard is left alone, whatever its shape', () => {
  const mainsailOnly = { id: 'Cam', uis: ['mainsail'], minSwitchboardVersion: '99.0.0' }
  assert.equal(describeUiPlugin({ file: 'cam.mjs', module: uiPluginModule(mainsailOnly) }, 'fluidd'), undefined)
})

test('a UI plugin that needs this Switchboard or an older one runs', () => {
  assert.equal(described('cam.mjs', { id: 'cam', minSwitchboardVersion: SWITCHBOARD_VERSION }).status, 'waiting')
  assert.equal(described('cam.mjs', { id: 'cam', minSwitchboardVersion: '0.0.1' }).status, 'waiting')
})

test('a file that names no version still runs, with or without the old setup', () => {
  assert.equal(describedOld({ id: 'cam', onMount: noMount }).status, 'waiting')
  assert.equal(describedOld({ id: 'cam', setup: noMount }).status, 'waiting')
})

test('the old setup runs only for a file that names a version from before onMount', () => {
  assert.equal(describedOld({ id: 'cam', setup: noMount, minSwitchboardVersion: '0.1.0-pre.3' }).status, 'waiting')
  assert.equal(describedOld({ id: 'cam', setup: noMount, minSwitchboardVersion: '0.1.0-pre.4' }).problem, 'It has no onMount function.')
})

test('an old setup file with an onUnmount that is not a function is refused for it', () => {
  assert.equal(describedOld({ id: 'cam', setup: noMount, onUnmount: 'later' }).problem, 'Its onUnmount must be a function.')
})

test('a valid UI plugin takes its id as title when it has none', () => {
  const entry = described('cam.mjs', { id: 'cam', capabilities: ['camera'] })
  assert.equal(entry.title, 'cam')
  assert.equal(entry.status, 'waiting')
  assert.deepEqual(entry.capabilities, ['camera'])
})

test('the first file to claim an id keeps it', () => {
  const entries = rejectDuplicateIds([described('a.mjs', { id: 'cam' }), described('b.mjs', { id: 'cam' })])
  assert.equal(entries[0].status, 'waiting')
  assert.equal(entries[1].status, 'invalid')
  assert.equal(entries[1].problem, 'The UI plugin in a.mjs already uses the id cam.')
})

test('a pick falls back to the first enabled provider when the stored one is off or gone', () => {
  const uiPlugins = [described('a.mjs', { id: 'mjpeg', capabilities: ['camera'] }), described('b.mjs', { id: 'webrtc', capabilities: ['camera'] })]
  assert.deepEqual(capabilityPicks(uiPlugins, { enabled: {}, picks: { camera: 'gone' }, config: {} }), { camera: 'mjpeg' })
  assert.deepEqual(capabilityPicks(uiPlugins, { enabled: { mjpeg: false }, picks: {}, config: {} }), { camera: 'webrtc' })
  assert.deepEqual(capabilityPicks(uiPlugins, { enabled: { mjpeg: false, webrtc: false }, picks: {}, config: {} }), { camera: null })
  assert.deepEqual(selectUiPlugins(uiPlugins, { enabled: { mjpeg: false }, picks: {}, config: {} }).map(uiPlugin => uiPlugin.status), ['off', 'waiting'])
})

test('every shared tile has a name in both UIs', () => {
  sharedTileNames().forEach(function checkTile (sharedName) {
    assert.match(uiTileName(sharedName, 'fluidd'), /-card$/)
    assert.match(uiTileName(sharedName, 'mainsail'), /-panel$/)
  })
  assert.equal(uiTileName('camera', 'mainsail'), 'webcam-panel')
  assert.equal(uiTileName('extruder', 'mainsail'), 'extruder-control-panel')
  assert.equal(uiTileName('extruder', 'fluidd'), 'toolhead-card')
  assert.throws(() => uiTileName('toString', 'fluidd'), /Unknown shared tile "toString"/)
})

test('only .mjs files and shown folders of the folder listing are loaded, sorted by name, from the UI\'s Moonraker address', async () => {
  const askedPaths = []
  const connection = {
    listFolder: async function recordPath (path) {
      askedPaths.push(path)
      return { dirs: [{ dirname: 'folder.mjs' }, { dirname: '.trash' }], files: [{ filename: 'b.mjs' }, { filename: 'notes.txt' }, { filename: '._b.mjs' }, { filename: 'a b.mjs' }] }
    }
  }
  const fileNames = await listModuleFiles(connection)
  assert.deepEqual(askedPaths, [UI_PLUGIN_FOLDER])
  assert.deepEqual(fileNames, ['a b.mjs', 'b.mjs', 'folder.mjs/'], 'a shown folder is a folder ui-plugin, whatever its name')

  const reader = recordingReader(null)
  await importModules(reader, PRINTER_URL, ['a b.mjs', 'b.mjs'])
  assert.deepEqual(reader.fetchedUrls, [
    `${PRINTER_URL}/server/files/${UI_PLUGIN_FOLDER}/a%20b.mjs`,
    `${PRINTER_URL}/server/files/${UI_PLUGIN_FOLDER}/b.mjs`
  ])
  assert.deepEqual(reader.fetchOptions, [{ cache: 'no-store' }, { cache: 'no-store' }], 'never the browser\'s copy of an older file')
})

test('a printer with logins on gets a one-use token with each file download', async () => {
  const reader = recordingReader('one/use+token')
  await importModules(reader, PRINTER_URL, ['camera.mjs'])
  assert.deepEqual(reader.fetchedUrls, [`${PRINTER_URL}/server/files/${UI_PLUGIN_FOLDER}/camera.mjs?token=one%2Fuse%2Btoken`])
})

test('a file the printer refuses fails only that UI plugin, and the error never shows the token', async () => {
  const reader = {
    ...recordingReader('secret-token'),
    fetchFn: async () => ({ ok: false, status: 401 })
  }
  const [loadedFile] = await importModules(reader, PRINTER_URL, ['camera.mjs'])
  assert.equal(loadedFile.file, 'camera.mjs')
  assert.match(loadedFile.error.message, /camera\.mjs answered 401/)
  assert.doesNotMatch(loadedFile.error.message, /secret-token|server\/files/)
})

test('a folder listing that is not a list is an error', async () => {
  await assert.rejects(listModuleFiles({ listFolder: async () => ({}) }), /did not answer with a file list/)
})

test('only Moonraker\'s missing-folder answer reads as no UI plugins; any other refusal fails the load', async () => {
  const missing = { listFolder: async () => { throw { code: 400, message: `Directory does not exist (${UI_PLUGIN_FOLDER})` } } }
  assert.deepEqual(await listModuleFiles(missing), [])

  const refused = { code: 400, message: 'Invalid path' }
  await assert.rejects(listModuleFiles({ listFolder: async () => { throw refused } }), error => error === refused)
})

test('an error reads as its message, also when a UI rejects with a plain record or nothing', () => {
  assert.equal(errorText(new Error('bad patch')), 'bad patch')
  assert.equal(errorText({ code: 503, message: 'Klippy not ready' }), 'Klippy not ready')
  assert.equal(errorText(undefined), 'No answer from the printer.')
  assert.equal(errorText('timeout'), 'timeout')
})

test('a UI plugin that wins one capability but loses another gives its win to the next provider', () => {
  const uiPlugins = [
    described('a.mjs', { id: 'camera-light', capabilities: ['camera', 'light'] }),
    described('b.mjs', { id: 'webrtc', capabilities: ['camera'] }),
    described('c.mjs', { id: 'lamp', capabilities: ['light'] })
  ]
  const settings = { enabled: {}, picks: { camera: 'webrtc' }, config: {} }
  assert.deepEqual(capabilityPicks(uiPlugins, settings), { camera: 'webrtc', light: 'lamp' })
  assert.deepEqual(selectUiPlugins(uiPlugins, settings).map(uiPlugin => uiPlugin.status), ['not-picked', 'waiting', 'waiting'])
})

test('file name order is by code point, the same in every browser language', async () => {
  const fileNames = await listModuleFiles(listingConnection([{ filename: 'mjpeg.mjs' }, { filename: 'Webcam.mjs' }]))
  assert.deepEqual(fileNames, ['Webcam.mjs', 'mjpeg.mjs'])
})

test('hidden files are never loaded, like the ._ copies a Mac leaves next to a file', async () => {
  const fileNames = await listModuleFiles(listingConnection([{ filename: '._camera.mjs' }, { filename: '.draft.mjs' }, { filename: 'camera.mjs' }]))
  assert.deepEqual(fileNames, ['camera.mjs'])
})
