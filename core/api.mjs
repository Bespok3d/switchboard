// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The api a snap-in's setup receives. It is the same object in Fluidd and in Mainsail: the
// adapter turns each call into what the UI in front of the user needs.

import { isComponent, registerPatcher, registerTile } from './tiles.mjs'
import { uiTileName } from './tile-map.mjs'
import { SETTING_KEY, isKebabName } from './snap-in.mjs'
import { setSnapInConfig } from './settings-changes.mjs'
import { configValue } from './settings-store.mjs'
import { failSnapIn, hasStopped } from './board.mjs'
import { hostFetch, withLoginToken } from './moonraker-request.mjs'

export function createSnapInApi (board, snapIn) {
  return Object.freeze({
    vue: board.host.vue,
    addTile: tile => addTile(board, snapIn, tile),
    patchTile: (sharedName, patcher) => patchTile(board, snapIn, sharedName, patcher),
    get printer () { return board.host.printerState() },
    get moonrakerUrl () { return hasStopped(board, snapIn) ? null : board.state.printerUrl },
    moonrakerFetch: (path, request) => moonrakerFetch(board, snapIn, path, request),
    gcode: script => sendGcode(board, snapIn, script),
    notify: message => notifyFromSnapIn(board, snapIn, message),
    settings: Object.freeze({
      get: key => configValue(board.state.settings, snapIn, key),
      set: (key, value) => saveSettingValue(board, snapIn, key, value)
    })
  })
}

// A failed snap-in, or one of a printer the user switched away from, was already cleared off the
// page, but its timers and handlers may still call the api: whatever it tries to add, send or save
// is refused, so nothing reaches the printer in front of the user.
function refuseWhenStopped (board, snapIn) {
  if (hasStopped(board, snapIn)) throw stoppedError(snapIn)
}

function stoppedError (snapIn) {
  return new Error(`The snap-in ${snapIn.id} has stopped.`)
}

function sendGcode (board, snapIn, script) {
  if (hasStopped(board, snapIn)) return Promise.reject(stoppedError(snapIn))
  return board.host.connection.gcodeScript(script)
}

// A snap-in runs from its text and has no address of its own, so it reaches Moonraker at the
// address and with the login of the UI's own connection. The stop check comes again after the token
// arrives: a switch while it was asked for must not send the request on.
async function moonrakerFetch (board, snapIn, path, request) {
  refuseWhenStopped(board, snapIn)
  const requestUrl = await withLoginToken(board.host.connection, `${board.state.printerUrl}/${path}`)
  refuseWhenStopped(board, snapIn)
  return hostFetch(board.host)(requestUrl, request)
}

function notifyFromSnapIn (board, snapIn, message) {
  if (hasStopped(board, snapIn)) return
  board.host.notify(`${snapIn.title}: ${message}`, 'info')
}

function addTile (board, snapIn, tile) {
  refuseWhenStopped(board, snapIn)
  if (!isKebabName(tile?.name)) throw new Error('addTile needs a name of lower-case words joined by dashes.')
  if (typeof tile.title !== 'string') throw new Error(`addTile "${tile.name}" needs a title.`)
  if (!isComponent(tile.component)) throw new Error(`addTile "${tile.name}" needs a component.`)

  const adapter = board.registry.adapter
  const componentName = adapter.tileComponentName(tile.name)
  registerTile(board.registry, {
    snapInId: snapIn.id,
    name: tile.name,
    title: tile.title,
    componentName,
    component: adapter.frameTile({ frame: board.host.frames.tile, componentName, title: tile.title, content: tile.component })
  })
}

// A patcher runs while the dashboard draws, so its failure is handled after the draw ends: the
// snap-in is then dropped once, and the tile falls back to the UI's own.
function patchTile (board, snapIn, sharedName, patcher) {
  refuseWhenStopped(board, snapIn)
  if (typeof patcher !== 'function') throw new Error(`patchTile "${sharedName}" needs a patch function.`)
  registerPatcher(board.registry, {
    snapInId: snapIn.id,
    componentName: uiTileName(sharedName, board.registry.adapter.uiName),
    patcher,
    onFailure: error => queueMicrotask(() => failSnapIn(board, snapIn, error))
  })
}

function saveSettingValue (board, snapIn, key, value) {
  if (hasStopped(board, snapIn)) return Promise.reject(stoppedError(snapIn))
  if (typeof key !== 'string' || !SETTING_KEY.test(key)) {
    return Promise.reject(new Error(`"${key}" is not a valid setting name.`))
  }
  return setSnapInConfig(board, snapIn.id, key, value)
}
