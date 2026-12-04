// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// A ui-plugin that is a folder: its index.mjs runs, and imports the files next to it.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createSwitchboard, fluiddAdapter } from '../index.mjs'
import { UI_PLUGIN_FOLDER } from '../loader.mjs'
import { SWITCHBOARD_VERSION } from '../version.mjs'
import { PRINTER_URL, fakeHost, uiPluginFolder, uiPluginModule } from './fake-host.mjs'

// The text of an index.mjs whose tile, named after the ui-plugin, has `titleExpression` as title.
function entryText (siblingImports, titleExpression, uiPluginId = 'tools') {
  return `${siblingImports}
export default {
  id: '${uiPluginId}',
  capabilities: [],
  uis: ['fluidd', 'mainsail'],
  minSwitchboardVersion: ${JSON.stringify(SWITCHBOARD_VERSION)},
  onMount (api) { api.addTile({ name: '${uiPluginId}', title: ${titleExpression}, component: {} }) }
}`
}

// A fresh name on globalThis for each test's files to log their runs in. Node keeps one module per
// file text, so the name also keeps a test's files from being another test's.
function runLogName () {
  const logName = `folderRunLog_${randomUUID().replaceAll('-', '_')}`
  globalThis[logName] = []
  return logName
}

function tileTitles (host) {
  return host.registry.state.tiles.map(tile => tile.title)
}

function loadedEntries (switchboard) {
  return switchboard.state.uiPlugins.map(uiPlugin => [uiPlugin.file, uiPlugin.status, uiPlugin.problem])
}

async function startedWith (uiPluginFiles, hostOptions = {}) {
  const host = fakeHost({ adapter: fluiddAdapter, uiPluginFiles, ...hostOptions })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)
  return { host, switchboard }
}

test('a folder runs its index.mjs, which imports, re-exports and runs the files next to it', async () => {
  const logName = runLogName()
  const { host, switchboard } = await startedWith({
    tools: uiPluginFolder({
      'index.mjs': entryText(
        "import { cardLabel } from './card.mjs'\nimport { spoolUnit, spoolCount } from './spools.mjs'\nimport './register.mjs'",
        `[cardLabel, spoolCount, spoolUnit, globalThis.${logName}.join(',')].join(' ')`
      ),
      'card.mjs': "import { unit } from './shared.mjs'\nexport const cardLabel = `Spools in ${unit}`",
      'spools.mjs': "export { unit as spoolUnit } from './shared.mjs'\nexport const spoolCount = 3",
      'shared.mjs': `globalThis.${logName}.push('shared')\nexport const unit = 'grams'`,
      'register.mjs': `globalThis.${logName}.push('register')`,
      'notes.txt': 'not code'
    })
  })

  assert.deepEqual(loadedEntries(switchboard), [['tools/', 'running', null]])
  assert.deepEqual(tileTitles(host), ['Spools in grams 3 grams shared,register'], 'a file two others import runs once')
  assert.ok(!host.requests.some(request => request.file === 'tools/notes.txt'), 'only .mjs files are downloaded')
})

test('folders and files load together in name order, and hidden folders are skipped', async () => {
  const folderEntry = uiPluginId => uiPluginFolder({ 'index.mjs': entryText('', `'${uiPluginId}'`, uiPluginId) })
  const { switchboard } = await startedWith({
    'b-file.mjs': uiPluginModule({ id: 'b-file', onMount: function mountNothing () {} }),
    'c-folder': folderEntry('c-folder'),
    'a-folder': folderEntry('a-folder'),
    '.trash': folderEntry('trash')
  })

  assert.deepEqual(switchboard.state.uiPlugins.map(uiPlugin => [uiPlugin.file, uiPlugin.id, uiPlugin.status]), [
    ['a-folder/', 'a-folder', 'running'],
    ['b-file.mjs', 'b-file', 'running'],
    ['c-folder/', 'c-folder', 'running']
  ])
})

test('a folder that cannot be linked is not loaded, says why, and leaves no address behind', async () => {
  const { host, switchboard } = await startedWith({
    'a-missing': uiPluginFolder({
      'index.mjs': entryText("import { cardLabel } from './card.mjs'", 'cardLabel'),
      'card.mjs': "import { unit } from './units.mjs'\nexport const cardLabel = unit"
    }),
    'b-loop': uiPluginFolder({
      'index.mjs': entryText("import { cardLabel } from './card.mjs'", 'cardLabel'),
      'card.mjs': "import { unit } from './shared.mjs'\nexport const cardLabel = unit",
      'shared.mjs': "import './card.mjs'\nexport const unit = 'grams'"
    }),
    'c-no-entry': uiPluginFolder({ 'main.mjs': entryText('', "'main'") }),
    'd-half-linked': uiPluginFolder({
      'index.mjs': entryText("import { cardLabel } from './card.mjs'\nimport { unit } from './units.mjs'", 'cardLabel'),
      'card.mjs': "export const cardLabel = 'Linked first'"
    }),
    'e-sub-folder': uiPluginFolder({ 'index.mjs': entryText("import { unit } from './lib/units.mjs'", 'unit') }),
    'f-throws': uiPluginFolder({
      'index.mjs': entryText("import { cardLabel } from './card.mjs'", 'cardLabel'),
      'card.mjs': "throw new Error('no spools')\nexport const cardLabel = 'Never'"
    }),
    'g-working': uiPluginFolder({
      'index.mjs': entryText("import { cardLabel } from './card.mjs'", 'cardLabel'),
      'card.mjs': "export const cardLabel = 'Working'"
    })
  })

  assert.deepEqual(loadedEntries(switchboard), [
    ['a-missing/', 'invalid', 'It could not be loaded: card.mjs imports ./units.mjs, which is not in the folder a-missing.'],
    ['b-loop/', 'invalid', 'It could not be loaded: Its files import each other in a loop: card.mjs imports shared.mjs imports card.mjs.'],
    ['c-no-entry/', 'invalid', 'It could not be loaded: The folder c-no-entry has no index.mjs.'],
    ['d-half-linked/', 'invalid', 'It could not be loaded: index.mjs imports ./units.mjs, which is not in the folder d-half-linked.'],
    ['e-sub-folder/', 'invalid', 'It could not be loaded: index.mjs imports ./lib/units.mjs: a file can only import the .mjs files next to it, as ./<file name>.mjs.'],
    ['f-throws/', 'invalid', 'It could not be loaded: no spools'],
    ['g-working/', 'running', null]
  ])
  assert.equal(host.moduleUrls.made.length, 3, 'one address each for the half-linked, the throwing and the working card')
  assert.deepEqual([...host.moduleUrls.released].sort(), [...host.moduleUrls.made].sort(), 'every address made is released')
})

test('the files of a folder are listed and downloaded with the UI\'s login, never from the browser\'s copy', async () => {
  const fetchOptions = []
  const host = fakeHost({
    adapter: fluiddAdapter,
    requestToken: 'one/use+token',
    uiPluginFiles: {
      tools: uiPluginFolder({
        'index.mjs': entryText("import { cardLabel } from './card.mjs'", 'cardLabel'),
        'card.mjs': "export const cardLabel = 'Tools'"
      })
    }
  })
  const recordingHost = {
    ...host,
    fetch: function recordOptions (fileUrl, options) {
      fetchOptions.push(options)
      return host.fetch(fileUrl, options)
    }
  }
  await createSwitchboard(recordingHost).start(PRINTER_URL)

  assert.ok(host.requests.some(request => request.action === 'list' && request.path === `${UI_PLUGIN_FOLDER}/tools`))
  assert.deepEqual(host.requests.filter(request => request.action === 'fetch').map(request => request.url).sort(), [
    `${PRINTER_URL}/server/files/${UI_PLUGIN_FOLDER}/tools/card.mjs?token=one%2Fuse%2Btoken`,
    `${PRINTER_URL}/server/files/${UI_PLUGIN_FOLDER}/tools/index.mjs?token=one%2Fuse%2Btoken`
  ])
  assert.deepEqual(fetchOptions, [{ cache: 'no-store' }, { cache: 'no-store' }])
})
