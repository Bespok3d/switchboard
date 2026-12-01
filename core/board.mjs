// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The switchboard's own reactive state: where loading stands, the printer the ui-plugins come from,
// the ui-plugins found, and the settings, so the settings page redraws when any of them changes.

import { dropUiPlugin } from './tiles.mjs'
import { errorText } from './ui-plugin.mjs'
import { emptySettings } from './settings-store.mjs'

export function createBoard (host) {
  return Object.freeze({
    registry: host.registry,
    host,
    state: host.vue.observable({
      phase: 'idle',
      printerUrl: null,
      loadNumber: 0,
      uiPlugins: [],
      settings: emptySettings(),
      loadProblem: null,
      refusedSaves: 0
    })
  })
}

export function updateUiPlugin (board, file, changes) {
  board.state.uiPlugins = board.state.uiPlugins.map(uiPlugin =>
    uiPlugin.file === file ? Object.freeze({ ...uiPlugin, ...changes }) : uiPlugin)
}

// A failed ui-plugin leaves no tile, no patch and no timer behind, and the rest of the page keeps
// working. It leaves the board before its onUnmount runs, so the api refuses calls made from there.
// One whose onMount still runs is unmounted when that onMount ends, never here.
export function failUiPlugin (board, uiPlugin, error) {
  if (hasStopped(board, uiPlugin)) return
  const failingEntry = currentEntry(board, uiPlugin)
  dropUiPlugin(board.registry, uiPlugin.id)
  updateUiPlugin(board, uiPlugin.file, { status: 'failed', problem: errorText(error) })
  board.host.notify(`${uiPlugin.title} stopped: ${errorText(error)}`, 'error')
  console.error(`Switchboard: the UI plugin ${uiPlugin.id} failed.`, error)
  if (failingEntry.status === 'running') runUnmount(failingEntry)
}

// The load number tells a ui-plugin of the current printer from one of a printer the user switched
// away from, even when both printers have a file of the same name.
function currentEntry (board, uiPlugin) {
  return board.state.uiPlugins.find(entry => entry.file === uiPlugin.file && entry.loadNumber === uiPlugin.loadNumber)
}

// Stopped means failed, or taken off the page with the printer it came from.
export function hasStopped (board, uiPlugin) {
  const entry = currentEntry(board, uiPlugin)
  return entry === undefined || entry.status === 'failed'
}

// An onUnmount may be async, so one that rejects is logged like one that throws.
export function runUnmount (uiPlugin) {
  if (uiPlugin.onUnmount === undefined) return
  try {
    Promise.resolve(uiPlugin.onUnmount()).catch(error => logUnmountFailure(uiPlugin, error))
  } catch (error) {
    logUnmountFailure(uiPlugin, error)
  }
}

function logUnmountFailure (uiPlugin, error) {
  console.error(`Switchboard: unmounting the UI plugin ${uiPlugin.id} failed.`, error)
}
