// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The switchboard's own reactive state: where loading stands, the printer the ui-plugins come from,
// the ui-plugins found, and the settings, so the settings page redraws when any of them changes.

import { dropUiPlugin } from './tiles.mjs'
import { errorText } from './ui-plugin.mjs'
import { emptySettings } from './settings-store.mjs'
import { WAIT_LIMIT_MS, withinWaitLimit } from './wait-limit.mjs'

// unmounts is kept out of the reactive state: it only tells the next load when the mounts and
// unmounts of the leaving ui-plugins end.
export function createBoard (host) {
  return Object.freeze({
    registry: host.registry,
    host,
    unmounts: { ending: Promise.resolve() },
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
  if (failingEntry.status === 'running') startUnmount(board, failingEntry)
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

// The next load waits for this work, so an onMount or onUnmount of a leaving ui-plugin never overlaps
// a new mount. The work is already bounded by the wait limit, and one that rejects still lets the
// next load go on.
export function holdNextLoad (board, work) {
  board.unmounts.ending = Promise.allSettled([board.unmounts.ending, work])
  return work
}

// An onMount that ends while the next load waits starts its onUnmount then, which adds a new hold,
// so the wait goes on until no hold is left.
export async function waitForLeavingUiPlugins (board) {
  const ending = board.unmounts.ending
  await ending
  if (board.unmounts.ending !== ending) await waitForLeavingUiPlugins(board)
}

export function startUnmount (board, uiPlugin) {
  return holdNextLoad(board, runUnmount(uiPlugin))
}

// The stop function onMount returned runs first, then onUnmount, like the old setup's stop function.
// Without a stop function onUnmount starts at once. Each step holds the next load for the wait limit
// at most. The promise never rejects: a failure is logged.
function runUnmount (uiPlugin) {
  if (uiPlugin.stopMount === undefined) return runUnmountStepInTime(uiPlugin, 'onUnmount')
  return runUnmountStepInTime(uiPlugin, 'stopMount').then(() => runUnmountStepInTime(uiPlugin, 'onUnmount'))
}

const UNMOUNT_STEP_TITLES = Object.freeze({ stopMount: 'stop function', onUnmount: 'onUnmount' })

function runUnmountStepInTime (uiPlugin, stepName) {
  return withinWaitLimit(runUnmountStep(uiPlugin, stepName))
    .then(stepEnded => warnIfUnmountStepHangs(uiPlugin, stepName, stepEnded))
}

function warnIfUnmountStepHangs (uiPlugin, stepName, stepEnded) {
  if (stepEnded) return
  console.warn(`Switchboard: the ${UNMOUNT_STEP_TITLES[stepName]} of the UI plugin ${uiPlugin.id} has not ended after ${WAIT_LIMIT_MS / 1000} s, so Switchboard goes on without it.`)
}

// An unmount step may be async, so one that rejects is logged like one that throws.
function runUnmountStep (uiPlugin, stepName) {
  if (uiPlugin[stepName] === undefined) return Promise.resolve()
  try {
    return Promise.resolve(uiPlugin[stepName]()).catch(error => logUnmountFailure(uiPlugin, error))
  } catch (error) {
    logUnmountFailure(uiPlugin, error)
    return Promise.resolve()
  }
}

function logUnmountFailure (uiPlugin, error) {
  console.error(`Switchboard: unmounting the UI plugin ${uiPlugin.id} failed.`, error)
}
