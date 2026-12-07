// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The api a ui-plugin's onMount receives. It is the same object in Fluidd and in Mainsail: the
// adapter turns each call into what the UI in front of the user needs.

import { isComponent, registerPatcher, registerTile } from './tiles.mjs'
import { registerPage } from './pages.mjs'
import { uiTileName } from './tile-map.mjs'
import { SETTING_KEY, isKebabName } from './ui-plugin.mjs'
import { setUiPluginConfig } from './settings-changes.mjs'
import { configValue } from './settings-store.mjs'
import { failUiPlugin, hasStopped } from './board.mjs'
import { hostFetch, withLoginToken } from './moonraker-request.mjs'

export function createUiPluginApi (board, uiPlugin) {
  return Object.freeze({
    vue: board.host.vue,
    ui: board.registry.adapter.uiName,
    store: board.host.store,
    socket: board.host.socket(),
    addTile: tile => addTile(board, uiPlugin, tile),
    patchTile: (sharedName, patcher) => patchTile(board, uiPlugin, sharedName, patcher),
    addPage: page => addPage(board, uiPlugin, page),
    get printer () { return board.host.printerState() },
    get moonrakerUrl () { return hasStopped(board, uiPlugin) ? null : board.state.printerUrl },
    moonrakerFetch: (path, request) => moonrakerFetch(board, uiPlugin, path, request),
    gcode: script => sendGcode(board, uiPlugin, script),
    notify: message => notifyFromUiPlugin(board, uiPlugin, message),
    spoolman: spoolmanApi(board, uiPlugin),
    laneSpoolDialog: board.registry.adapter.spoolman.laneSpoolDialog(lanePort(board, uiPlugin)),
    toolSpoolDialog: board.registry.adapter.spoolman.toolSpoolDialog(lanePort(board, uiPlugin)),
    settings: Object.freeze({
      get: key => configValue(board.state.settings, uiPlugin, key),
      set: (key, value) => saveSettingValue(board, uiPlugin, key, value)
    })
  })
}

// A failed ui-plugin, or one of a printer the user switched away from, was already cleared off the
// page, but its timers and handlers may still call the api: whatever it tries to add, send or save
// through Switchboard is refused, so none of it reaches the printer in front of the user. The UI's
// own store and socket are not Switchboard's to refuse; the ui-plugin undoes their use in onUnmount.
function refuseWhenStopped (board, uiPlugin) {
  if (hasStopped(board, uiPlugin)) throw stoppedError(uiPlugin)
}

function stoppedError (uiPlugin) {
  return new Error(`The UI plugin ${uiPlugin.id} has stopped.`)
}

function sendGcode (board, uiPlugin, script) {
  if (hasStopped(board, uiPlugin)) return Promise.reject(stoppedError(uiPlugin))
  return board.host.connection.gcodeScript(script)
}

// A ui-plugin runs from its text and has no address of its own, so it reaches Moonraker at the
// address and with the login of the UI's own connection. The stop check comes again after the token
// arrives: a switch while it was asked for must not send the request on.
async function moonrakerFetch (board, uiPlugin, path, request) {
  refuseWhenStopped(board, uiPlugin)
  const requestUrl = await withLoginToken(board.host.connection, `${board.state.printerUrl}/${path}`)
  refuseWhenStopped(board, uiPlugin)
  return hostFetch(board.host)(requestUrl, request)
}

function notifyFromUiPlugin (board, uiPlugin, message) {
  if (hasStopped(board, uiPlugin)) return
  board.host.notify(`${uiPlugin.title}: ${message}`, 'info')
}

// Each UI keeps Spoolman's spools in a store module of its own, and works out Spoolman's address in a
// way of its own: the adapter knows where.
function spoolmanApi (board, uiPlugin) {
  const spoolman = board.registry.adapter.spoolman
  const store = board.host.store
  return Object.freeze({
    get installed () { return spoolman.installed(store) },
    get address () { return spoolman.address(store) },
    get spools () { return spoolman.spools(store) },
    refresh: () => refreshSpools(board, uiPlugin)
  })
}

function refreshSpools (board, uiPlugin) {
  if (hasStopped(board, uiPlugin)) return Promise.reject(stoppedError(uiPlugin))
  return Promise.resolve(board.host.store.dispatch(board.registry.adapter.spoolman.refreshAction))
}

function lanePort (board, uiPlugin) {
  return Object.freeze({
    store: board.host.store,
    printer: () => board.host.printerState(),
    gcode: script => sendGcode(board, uiPlugin, script),
    notify: message => notifyFromUiPlugin(board, uiPlugin, message)
  })
}

function addTile (board, uiPlugin, tile) {
  refuseWhenStopped(board, uiPlugin)
  if (!isKebabName(tile?.name)) throw new Error('addTile needs a name of lower-case words joined by dashes.')
  if (typeof tile.title !== 'string') throw new Error(`addTile "${tile.name}" needs a title.`)
  if (!isComponent(tile.component)) throw new Error(`addTile "${tile.name}" needs a component.`)
  if (tile.titleActions !== undefined && !isComponent(tile.titleActions)) {
    throw new Error(`addTile "${tile.name}" needs titleActions to be a component.`)
  }

  const adapter = board.registry.adapter
  const componentName = adapter.tileComponentName(tile.name)
  registerTile(board.registry, {
    uiPluginId: uiPlugin.id,
    name: tile.name,
    title: tile.title,
    componentName,
    component: adapter.frameTile({
      frame: board.host.frames.tile, componentName, title: tile.title, content: tile.component, titleActions: tile.titleActions
    })
  })
}

function addPage (board, uiPlugin, page) {
  refuseWhenStopped(board, uiPlugin)
  if (!isKebabName(page?.name)) throw new Error('addPage needs a name of lower-case words joined by dashes.')
  if (!isKebabName(page.path)) throw new Error(`addPage "${page.name}" needs a path of lower-case words joined by dashes.`)
  if (typeof page.title !== 'string') throw new Error(`addPage "${page.name}" needs a title.`)
  if (typeof page.icon !== 'string') throw new Error(`addPage "${page.name}" needs an icon.`)
  if (!isComponent(page.component)) throw new Error(`addPage "${page.name}" needs a component.`)
  registerPage(board.registry, {
    uiPluginId: uiPlugin.id, name: page.name, path: page.path, title: page.title, icon: page.icon, component: page.component
  })
}

// A patcher runs while the dashboard draws, so its failure is handled after the draw ends: the
// ui-plugin is then dropped once, and the tile falls back to the UI's own.
function patchTile (board, uiPlugin, sharedName, patcher) {
  refuseWhenStopped(board, uiPlugin)
  if (typeof patcher !== 'function') throw new Error(`patchTile "${sharedName}" needs a patch function.`)
  registerPatcher(board.registry, {
    uiPluginId: uiPlugin.id,
    componentName: uiTileName(sharedName, board.registry.adapter.uiName),
    patcher,
    onFailure: error => queueMicrotask(() => failUiPlugin(board, uiPlugin, error))
  })
}

function saveSettingValue (board, uiPlugin, key, value) {
  if (hasStopped(board, uiPlugin)) return Promise.reject(stoppedError(uiPlugin))
  if (typeof key !== 'string' || !SETTING_KEY.test(key)) {
    return Promise.reject(new Error(`"${key}" is not a valid setting name.`))
  }
  return setUiPluginConfig(board, uiPlugin.id, key, value)
}
