// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The switchboard's own reactive state: where loading stands, the snap-ins found, and the
// settings, so the settings page redraws when any of them changes.

import { dropSnapIn } from './tiles.mjs'
import { errorText } from './snap-in.mjs'
import { emptySettings } from './settings-store.mjs'

export function createBoard (host) {
  return Object.freeze({
    registry: host.registry,
    host,
    state: host.vue.observable({ phase: 'idle', snapIns: [], settings: emptySettings(), loadProblem: null, refusedSaves: 0 })
  })
}

export function updateSnapIn (board, file, changes) {
  board.state.snapIns = board.state.snapIns.map(snapIn =>
    snapIn.file === file ? Object.freeze({ ...snapIn, ...changes }) : snapIn)
}

// A failed snap-in leaves no tile and no patch behind, and the rest of the page keeps working.
export function failSnapIn (board, snapIn, error) {
  if (hasFailed(board, snapIn)) return
  dropSnapIn(board.registry, snapIn.id)
  updateSnapIn(board, snapIn.file, { status: 'failed', problem: errorText(error) })
  board.host.notify(`${snapIn.title} stopped: ${errorText(error)}`, 'error')
  console.error(`Switchboard: the snap-in ${snapIn.id} failed.`, error)
}

export function hasFailed (board, snapIn) {
  return board.state.snapIns.find(entry => entry.file === snapIn.file)?.status === 'failed'
}
