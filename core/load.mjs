// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Loads the ui-plugins of the printer the UI is connected to, and takes them all off the page again
// when the user switches to another printer, so the page shows what that printer alone would show.

import { failUiPlugin, hasStopped, runUnmount, updateUiPlugin } from './board.mjs'
import { createUiPluginApi } from './api.mjs'
import { importInBrowser, importModules, listModuleFiles } from './loader.mjs'
import { hostFetch } from './moonraker-request.mjs'
import { describeUiPlugin, errorText, rejectDuplicateIds } from './ui-plugin.mjs'
import { selectUiPlugins } from './selection.mjs'
import { emptySettings, readSettings } from './settings-store.mjs'
import { dropAllUiPlugins } from './tiles.mjs'

// A reconnect to the same printer keeps its ui-plugins running. A failed load mounted nothing, so
// the next connect tries again.
export async function start (board, printerUrl) {
  if (isLoadedFrom(board, printerUrl)) return
  stop(board)
  const { loadNumber } = board.state
  board.state.printerUrl = printerUrl
  board.state.phase = 'loading'
  const loaded = await loadUiPlugins(board, printerUrl, loadNumber)
  if (!isCurrentLoad(board, loadNumber)) return
  if (loaded.failed) {
    reportLoadFailure(board, loaded.error)
    return
  }
  board.state.settings = loaded.settings
  board.state.uiPlugins = loaded.uiPlugins
  board.state.phase = 'ready'
  await runMounts(board, loaded.uiPlugins.filter(uiPlugin => uiPlugin.status === 'waiting'))
}

// The ui-plugins leave the board before their onUnmount runs, so an onUnmount that still sends
// G-code is refused instead of reaching the printer the user switched to. The new load number drops
// any load or settings save still running for them. A ui-plugin whose onMount still runs is
// unmounted when that onMount ends.
export function stop (board) {
  const leavingUiPlugins = board.state.uiPlugins
  board.state.loadNumber += 1
  board.state.uiPlugins = []
  leavingUiPlugins.filter(isRunning).forEach(runUnmount)
  dropAllUiPlugins(board.registry)
  board.state.phase = 'idle'
  board.state.printerUrl = null
  board.state.settings = emptySettings()
  board.state.loadProblem = null
}

function isRunning (uiPlugin) {
  return uiPlugin.status === 'running'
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
  board.host.notify(`Switchboard could not load the UI plugins: ${errorText(error)}`, 'error')
  console.error('Switchboard: loading the UI plugins failed.', error)
}

async function loadUiPlugins (board, printerUrl, loadNumber) {
  try {
    return { failed: false, ...await readUiPlugins(board, printerUrl, loadNumber) }
  } catch (error) {
    return { failed: true, error }
  }
}

async function readUiPlugins (board, printerUrl, loadNumber) {
  const { host } = board
  const settings = await readSettings(host.connection)
  const fileNames = await listModuleFiles(host.connection)
  const loadedFiles = await importModules(uiPluginReader(host), printerUrl, fileNames)
  const uiPlugins = rejectDuplicateIds(loadedFiles
    .map(loadedFile => describeUiPlugin(loadedFile, board.registry.adapter.uiName))
    .filter(Boolean))
  return {
    settings,
    uiPlugins: selectUiPlugins(uiPlugins, settings).map(uiPlugin => Object.freeze({ ...uiPlugin, loadNumber }))
  }
}

function uiPluginReader (host) {
  return {
    connection: host.connection,
    fetchFn: hostFetch(host),
    importFn: host.importSource ?? importInBrowser
  }
}

// One at a time and in file name order, so tiles land in the same order on every load.
async function runMounts (board, waiting) {
  if (waiting.length === 0) return
  await runMount(board, waiting[0])
  await runMounts(board, waiting.slice(1))
}

// Every onMount that was called gets its onUnmount: one that threw, or that lost its printer or
// failed while it ran, is unmounted as soon as it ends.
async function runMount (board, uiPlugin) {
  if (hasStopped(board, uiPlugin)) return
  const outcome = await mountOutcome(board, uiPlugin)
  settleMount(board, uiPlugin, outcome)
  if (hasStopped(board, uiPlugin)) runUnmount(uiPlugin)
}

async function mountOutcome (board, uiPlugin) {
  try {
    await uiPlugin.onMount(createUiPluginApi(board, uiPlugin))
    return { failed: false }
  } catch (error) {
    return { failed: true, error }
  }
}

function settleMount (board, uiPlugin, outcome) {
  if (outcome.failed) {
    failUiPlugin(board, uiPlugin, outcome.error)
    return
  }
  if (hasStopped(board, uiPlugin)) return
  updateUiPlugin(board, uiPlugin.file, { status: 'running' })
}
