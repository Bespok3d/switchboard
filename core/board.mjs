// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The switchboard's own reactive state: where loading stands, the printer the snap-ins come from,
// the snap-ins found, and the settings, so the settings page redraws when any of them changes.

import { dropSnapIn } from './tiles.mjs'
import { errorText } from './snap-in.mjs'
import { emptySettings } from './settings-store.mjs'

export function createBoard (host) {
  return Object.freeze({
    registry: host.registry,
    host,
    state: host.vue.observable({
      phase: 'idle',
      modulesUrl: null,
      loadNumber: 0,
      snapIns: [],
      settings: emptySettings(),
      loadProblem: null,
      refusedSaves: 0
    })
  })
}

export function updateSnapIn (board, file, changes) {
  board.state.snapIns = board.state.snapIns.map(snapIn =>
    snapIn.file === file ? Object.freeze({ ...snapIn, ...changes }) : snapIn)
}

// A failed snap-in leaves no tile, no patch and no timer behind, and the rest of the page keeps
// working.
export function failSnapIn (board, snapIn, error) {
  if (hasStopped(board, snapIn)) return
  runStop(currentEntry(board, snapIn))
  dropSnapIn(board.registry, snapIn.id)
  updateSnapIn(board, snapIn.file, { status: 'failed', problem: errorText(error), stop: undefined })
  board.host.notify(`${snapIn.title} stopped: ${errorText(error)}`, 'error')
  console.error(`Switchboard: the snap-in ${snapIn.id} failed.`, error)
}

// The load number tells a snap-in of the current printer from one of a printer the user switched
// away from, even when both printers have a file of the same name.
function currentEntry (board, snapIn) {
  return board.state.snapIns.find(entry => entry.file === snapIn.file && entry.loadNumber === snapIn.loadNumber)
}

// Stopped means failed, or taken off the page with the printer it came from.
export function hasStopped (board, snapIn) {
  const entry = currentEntry(board, snapIn)
  return entry === undefined || entry.status === 'failed'
}

// A stop may be async, so a stop that rejects is logged like one that throws.
export function runStop (snapIn) {
  if (typeof snapIn.stop !== 'function') return
  try {
    Promise.resolve(snapIn.stop()).catch(error => logStopFailure(snapIn, error))
  } catch (error) {
    logStopFailure(snapIn, error)
  }
}

function logStopFailure (snapIn, error) {
  console.error(`Switchboard: stopping the snap-in ${snapIn.id} failed.`, error)
}
