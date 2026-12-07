// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The tile registry: the tiles and pages ui-plugins add and the patches they lay over the UI's own tiles. The
// dashboard asks it which component to draw for a tile name, so it holds the only reactive state
// the UI and the ui-plugins share.

export const UI_PLUGIN_TILE_PREFIX = 'switchboard-'

export function isUiPluginTileId (tileId) {
  return typeof tileId === 'string' && tileId.startsWith(UI_PLUGIN_TILE_PREFIX)
}

export function createTileRegistry (vue, adapter) {
  return Object.freeze({
    adapter,
    state: vue.observable({ tiles: [], patchers: [], pages: [] }),
    patchedByName: new Map()
  })
}

// Entries are frozen so Vue never walks into the components they carry and makes them reactive.
export function registerTile (registry, tile) {
  const taken = registry.state.tiles.find(entry => entry.componentName === tile.componentName)
  if (taken) {
    throw new Error(`The tile "${tile.name}" is already added by the UI plugin ${taken.uiPluginId}.`)
  }
  registry.state.tiles = [...registry.state.tiles, Object.freeze({ ...tile })]
}

export function registerPatcher (registry, patcherEntry) {
  registry.state.patchers = [...registry.state.patchers, Object.freeze({ ...patcherEntry })]
}

export function dropUiPlugin (registry, uiPluginId) {
  registry.state.tiles = registry.state.tiles.filter(entry => entry.uiPluginId !== uiPluginId)
  registry.state.patchers = registry.state.patchers.filter(entry => entry.uiPluginId !== uiPluginId)
  registry.state.pages = registry.state.pages.filter(entry => entry.uiPluginId !== uiPluginId)
}

// A printer switch takes every ui-plugin off the page, with the patched copies of the UI's own tiles.
export function dropAllUiPlugins (registry) {
  registry.state.tiles = []
  registry.state.patchers = []
  registry.state.pages = []
  registry.patchedByName.clear()
}

export function registeredTileIds (registry) {
  return registry.state.tiles.map(entry => entry.componentName)
}

export function registeredTileTitle (registry, componentName) {
  return registry.state.tiles.find(entry => entry.componentName === componentName)?.title
}

// Returns what a dashboard hands to <component :is>: a ui-plugin tile, the UI's own tile with the
// ui-plugin patches applied, or the name unchanged so the UI resolves it as it always did.
export function resolveTile (registry, componentName, localComponents) {
  const tile = registry.state.tiles.find(entry => entry.componentName === componentName)
  if (tile) return tile.component

  const patchers = registry.state.patchers.filter(entry => entry.componentName === componentName)
  if (patchers.length === 0) return componentName

  const ownTile = localComponent(localComponents, componentName)
  if (!ownTile) return componentName

  return patchedTile(registry, componentName, ownTile, patchers)
}

// The patched component is built once per patch list. A new object on every render would make Vue
// destroy and recreate the tile each time the dashboard redraws.
function patchedTile (registry, componentName, ownTile, patchers) {
  const cached = registry.patchedByName.get(componentName)
  if (cached && cached.ownTile === ownTile && samePatchers(cached.patchers, patchers)) {
    return cached.component
  }
  const component = patchers.reduce(applyPatcher, ownTile)
  registry.patchedByName.set(componentName, { ownTile, patchers, component })
  return component
}

function samePatchers (cachedPatchers, currentPatchers) {
  return cachedPatchers.length === currentPatchers.length &&
    cachedPatchers.every((patcherEntry, index) => patcherEntry === currentPatchers[index])
}

function applyPatcher (component, patcherEntry) {
  try {
    const patched = patcherEntry.patcher(component)
    if (isComponent(patched)) return patched
    patcherEntry.onFailure(new Error(`The patch for ${patcherEntry.componentName} returned no component.`))
    return component
  } catch (error) {
    patcherEntry.onFailure(error)
    return component
  }
}

export function isComponent (candidate) {
  return typeof candidate === 'function' || (typeof candidate === 'object' && candidate !== null)
}

function localComponent (localComponents, componentName) {
  const camelName = componentName.replace(/-(\w)/g, (_match, letter) => letter.toUpperCase())
  const pascalName = camelName.charAt(0).toUpperCase() + camelName.slice(1)
  const knownName = [componentName, camelName, pascalName].find(name => localComponents?.[name])
  return knownName ? localComponents[knownName] : undefined
}
