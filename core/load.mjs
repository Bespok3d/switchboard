// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Loads the snap-ins of the printer the UI is connected to, and takes them all off the page again
// when the user switches to another printer, so the page shows what that printer alone would show.

import { failSnapIn, hasStopped, runStop, updateSnapIn } from './board.mjs'
import { createSnapInApi } from './api.mjs'
import { importInBrowser, importModules, listModuleFiles } from './loader.mjs'
import { hostFetch } from './moonraker-request.mjs'
import { describeSnapIn, errorText, rejectDuplicateIds } from './snap-in.mjs'
import { selectSnapIns } from './selection.mjs'
import { emptySettings, readSettings } from './settings-store.mjs'
import { dropAllSnapIns } from './tiles.mjs'

// A reconnect to the same printer keeps its snap-ins running. A failed load ran no setup, so the
// next connect tries again.
export async function start (board, printerUrl) {
  if (isLoadedFrom(board, printerUrl)) return
  stop(board)
  const { loadNumber } = board.state
  board.state.printerUrl = printerUrl
  board.state.phase = 'loading'
  const loaded = await loadSnapIns(board, printerUrl, loadNumber)
  if (!isCurrentLoad(board, loadNumber)) return
  if (loaded.failed) {
    reportLoadFailure(board, loaded.error)
    return
  }
  board.state.settings = loaded.settings
  board.state.snapIns = loaded.snapIns
  board.state.phase = 'ready'
  await runSetups(board, loaded.snapIns.filter(snapIn => snapIn.status === 'waiting'))
}

// The snap-ins leave the board before their stop functions run, so a stop that still sends G-code
// is refused instead of reaching the printer the user switched to. The new load number drops any
// load or settings save still running for them.
export function stop (board) {
  const leavingSnapIns = board.state.snapIns
  board.state.loadNumber += 1
  board.state.snapIns = []
  leavingSnapIns.forEach(runStop)
  dropAllSnapIns(board.registry)
  board.state.phase = 'idle'
  board.state.printerUrl = null
  board.state.settings = emptySettings()
  board.state.loadProblem = null
}

function isLoadedFrom (board, printerUrl) {
  const { phase } = board.state
  return board.state.printerUrl === printerUrl && (phase === 'loading' || phase === 'ready')
}

// A load the user switched away from while it ran is dropped when it ends.
function isCurrentLoad (board, loadNumber) {
  return board.state.loadNumber === loadNumber
}

function reportLoadFailure (board, error) {
  board.state.phase = 'failed'
  board.state.loadProblem = errorText(error)
  board.host.notify(`Switchboard could not load the snap-ins: ${errorText(error)}`, 'error')
  console.error('Switchboard: loading the snap-ins failed.', error)
}

async function loadSnapIns (board, printerUrl, loadNumber) {
  try {
    return { failed: false, ...await readSnapIns(board, printerUrl, loadNumber) }
  } catch (error) {
    return { failed: true, error }
  }
}

async function readSnapIns (board, printerUrl, loadNumber) {
  const { host } = board
  const settings = await readSettings(host.connection)
  const fileNames = await listModuleFiles(host.connection)
  const loadedFiles = await importModules(snapInReader(host), printerUrl, fileNames)
  const snapIns = rejectDuplicateIds(loadedFiles
    .map(loadedFile => describeSnapIn(loadedFile, board.registry.adapter.uiName))
    .filter(Boolean))
  return {
    settings,
    snapIns: selectSnapIns(snapIns, settings).map(snapIn => Object.freeze({ ...snapIn, loadNumber }))
  }
}

function snapInReader (host) {
  return {
    connection: host.connection,
    fetchFn: hostFetch(host),
    importFn: host.importSource ?? importInBrowser
  }
}

// One at a time and in file name order, so tiles land in the same order on every load.
async function runSetups (board, waiting) {
  if (waiting.length === 0) return
  await runSetup(board, waiting[0])
  await runSetups(board, waiting.slice(1))
}

async function runSetup (board, snapIn) {
  if (hasStopped(board, snapIn)) return
  const outcome = await setupOutcome(board, snapIn)
  if (outcome.failed) {
    failSnapIn(board, snapIn, outcome.error)
    return
  }
  keepRunning(board, { ...snapIn, stop: outcome.stop })
}

async function setupOutcome (board, snapIn) {
  try {
    const stop = await snapIn.setup(createSnapInApi(board, snapIn))
    return { failed: false, stop: typeof stop === 'function' ? stop : undefined }
  } catch (error) {
    return { failed: true, error }
  }
}

// A snap-in that failed or lost its printer while its setup ran is stopped as soon as setup ends.
function keepRunning (board, snapIn) {
  if (hasStopped(board, snapIn)) {
    runStop(snapIn)
    return
  }
  updateSnapIn(board, snapIn.file, { status: 'running', stop: snapIn.stop })
}
