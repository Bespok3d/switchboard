// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { describeSnapIn, errorText, rejectDuplicateIds } from '../snap-in.mjs'
import { capabilityPicks, selectSnapIns } from '../selection.mjs'
import { sharedTileNames, uiTileName } from '../tile-map.mjs'
import { importModules, listModuleFiles } from '../loader.mjs'
import { MODULES_URL, snapInModule } from './fake-host.mjs'

function noSetup () {}

function described (file, snapIn) {
  return describeSnapIn({ file, module: snapInModule({ setup: noSetup, ...snapIn }) }, 'fluidd')
}

const SNAP_IN_PROBLEMS = [
  [{ id: 'Camera Tile' }, 'Its id must be lower-case words joined by dashes.'],
  [{ id: 'cam', capabilities: 'camera' }, 'Its capabilities must be a list of lower-case words joined by dashes.'],
  [{ id: 'cam', uis: 'fluidd' }, 'Its uis must be a list of UI names.'],
  [{ id: 'cam', setup: 'run' }, 'It has no setup function.'],
  [{ id: 'cam', title: 7 }, 'Its title must be text.'],
  [{ id: 'cam', settings: [{ key: 'fps', label: 'FPS', type: 'number', default: '30' }] }, 'Its settings must be a list of { key, label, type, default } with unique keys.'],
  [{ id: 'cam', settings: [{ key: 'fps', label: 'FPS', type: 'number', default: 30 }, { key: 'fps', label: 'Again', type: 'number', default: 1 }] }, 'Its settings must be a list of { key, label, type, default } with unique keys.']
]

SNAP_IN_PROBLEMS.forEach(function testProblem ([snapIn, problem]) {
  test(`a snap-in export is refused: ${problem} (${JSON.stringify(snapIn)})`, () => {
    const entry = described('cam.mjs', snapIn)
    assert.equal(entry.status, 'invalid')
    assert.equal(entry.problem, problem)
  })
})

test('a file without a default export is refused', () => {
  assert.equal(describeSnapIn({ file: 'empty.mjs', module: {} }, 'fluidd').problem, 'It has no default export.')
})

test('a valid snap-in takes its id as title when it has none', () => {
  const entry = described('cam.mjs', { id: 'cam', capabilities: ['camera'] })
  assert.equal(entry.title, 'cam')
  assert.equal(entry.status, 'waiting')
  assert.deepEqual(entry.capabilities, ['camera'])
})

test('the first file to claim an id keeps it', () => {
  const entries = rejectDuplicateIds([described('a.mjs', { id: 'cam' }), described('b.mjs', { id: 'cam' })])
  assert.equal(entries[0].status, 'waiting')
  assert.equal(entries[1].status, 'invalid')
  assert.equal(entries[1].problem, 'The snap-in in a.mjs already uses the id cam.')
})

test('a pick falls back to the first enabled provider when the stored one is off or gone', () => {
  const snapIns = [described('a.mjs', { id: 'mjpeg', capabilities: ['camera'] }), described('b.mjs', { id: 'webrtc', capabilities: ['camera'] })]
  assert.deepEqual(capabilityPicks(snapIns, { enabled: {}, picks: { camera: 'gone' }, config: {} }), { camera: 'mjpeg' })
  assert.deepEqual(capabilityPicks(snapIns, { enabled: { mjpeg: false }, picks: {}, config: {} }), { camera: 'webrtc' })
  assert.deepEqual(capabilityPicks(snapIns, { enabled: { mjpeg: false, webrtc: false }, picks: {}, config: {} }), { camera: null })
  assert.deepEqual(selectSnapIns(snapIns, { enabled: { mjpeg: false }, picks: {}, config: {} }).map(snapIn => snapIn.status), ['off', 'waiting'])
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

test('only .mjs files of the folder listing are loaded, sorted by name, with a cache bust', async () => {
  const listing = [
    { name: 'b.mjs', type: 'file', mtime: 'Tue' },
    { name: 'notes.txt', type: 'file', mtime: 'Tue' },
    { name: 'folder.mjs', type: 'directory', mtime: 'Tue' },
    { name: 'a b.mjs', type: 'file', mtime: 'Mon' }
  ]
  const files = await listModuleFiles(async () => ({ status: 200, ok: true, json: async () => listing }), MODULES_URL)
  assert.deepEqual(files, [{ name: 'a b.mjs', mtime: 'Mon' }, { name: 'b.mjs', mtime: 'Tue' }])

  const askedUrls = []
  await importModules(async function recordUrl (moduleUrl) { askedUrls.push(moduleUrl); return {} }, MODULES_URL, files, 3)
  assert.deepEqual(askedUrls, [`${MODULES_URL}a%20b.mjs?v=Mon&load=3`, `${MODULES_URL}b.mjs?v=Tue&load=3`])
})

test('a folder listing that is not a list is an error', async () => {
  await assert.rejects(listModuleFiles(async () => ({ status: 200, ok: true, json: async () => ({}) }), MODULES_URL),
    /did not answer with a file list/)
})

test('an error reads as its message, also when a UI rejects with a plain record or nothing', () => {
  assert.equal(errorText(new Error('bad patch')), 'bad patch')
  assert.equal(errorText({ code: 503, message: 'Klippy not ready' }), 'Klippy not ready')
  assert.equal(errorText(undefined), 'No answer from the printer.')
  assert.equal(errorText('timeout'), 'timeout')
})

test('a snap-in that wins one capability but loses another gives its win to the next provider', () => {
  const snapIns = [
    described('a.mjs', { id: 'camera-light', capabilities: ['camera', 'light'] }),
    described('b.mjs', { id: 'webrtc', capabilities: ['camera'] }),
    described('c.mjs', { id: 'lamp', capabilities: ['light'] })
  ]
  const settings = { enabled: {}, picks: { camera: 'webrtc' }, config: {} }
  assert.deepEqual(capabilityPicks(snapIns, settings), { camera: 'webrtc', light: 'lamp' })
  assert.deepEqual(selectSnapIns(snapIns, settings).map(snapIn => snapIn.status), ['not-picked', 'waiting', 'waiting'])
})

test('file name order is by code point, the same in every browser language', async () => {
  const listing = [{ name: 'mjpeg.mjs', type: 'file' }, { name: 'Webcam.mjs', type: 'file' }]
  const files = await listModuleFiles(async () => ({ status: 200, ok: true, json: async () => listing }), MODULES_URL)
  assert.deepEqual(files.map(file => file.name), ['Webcam.mjs', 'mjpeg.mjs'])
})
