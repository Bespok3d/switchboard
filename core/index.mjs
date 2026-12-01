// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The switchboard: loads the snap-ins from /ui-modules/, runs the ones that are on and picked, and
// offers the settings page. The UI patch hands in everything UI-specific through `host`.

import { createBoard, failSnapIn, updateSnapIn } from './board.mjs'
import { createSnapInApi } from './api.mjs'
import { importInBrowser, importModules, listModuleFiles } from './loader.mjs'
import { describeSnapIn, errorText, rejectDuplicateIds } from './snap-in.mjs'
import { selectSnapIns } from './selection.mjs'
import { readSettings } from './settings-store.mjs'
import { createSettingsPage } from './settings-page.mjs'

export { createTileRegistry, isSnapInTileId, registeredTileIds, resolveTile } from './tiles.mjs'
export { sharedTileNames } from './tile-map.mjs'
export { fluiddAdapter, containersToSave, dashboardContainers } from './adapters/fluidd.mjs'
export { mainsailAdapter, panelTitle, panelsToSave, possiblePanelNames } from './adapters/mainsail.mjs'
export { uncachedListParams, uncachedObjects } from './uncached-request.mjs'

export function createSwitchboard (host) {
  const board = createBoard(host)
  return Object.freeze({
    state: board.state,
    start: () => start(board),
    settingsPage: createSettingsPage(board)
  })
}

// The switchboard starts once per page load: snap-ins add tiles and patches, and there is no
// undoing them short of a reload. A failed load ran no setup, so the next connect tries again.
async function start (board) {
  if (board.state.phase !== 'idle' && board.state.phase !== 'failed') return
  board.state.phase = 'loading'
  board.state.loadProblem = null
  try {
    await loadSnapIns(board)
  } catch (error) {
    board.state.phase = 'failed'
    board.state.loadProblem = errorText(error)
    board.host.notify(`Switchboard could not load the snap-ins: ${errorText(error)}`, 'error')
    console.error('Switchboard: loading the snap-ins failed.', error)
    return
  }
  board.state.phase = 'ready'
  await runSetups(board, board.state.snapIns.filter(snapIn => snapIn.status === 'waiting'))
}

async function loadSnapIns (board) {
  const { host } = board
  const settings = await readSettings(host.connection)
  const files = await listModuleFiles(host.fetch ?? globalThis.fetch.bind(globalThis), host.modulesUrl)
  const loadedFiles = await importModules(host.importModule ?? importInBrowser, host.modulesUrl, files)
  const snapIns = rejectDuplicateIds(loadedFiles
    .map(loadedFile => describeSnapIn(loadedFile, board.registry.adapter.uiName))
    .filter(Boolean))
  board.state.settings = settings
  board.state.snapIns = selectSnapIns(snapIns, settings)
}

// One at a time and in file name order, so tiles land in the same order on every load.
async function runSetups (board, waiting) {
  if (waiting.length === 0) return
  await runSetup(board, waiting[0])
  await runSetups(board, waiting.slice(1))
}

async function runSetup (board, snapIn) {
  try {
    await snapIn.setup(createSnapInApi(board, snapIn))
  } catch (error) {
    failSnapIn(board, snapIn, error)
    return
  }
  const current = board.state.snapIns.find(entry => entry.file === snapIn.file)
  if (current.status === 'waiting') updateSnapIn(board, snapIn.file, { status: 'running' })
}
