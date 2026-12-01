// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The tiles both UIs ship, under one shared name, so a ui-plugin patches "toolhead" once and the
// patch lands on Fluidd's card and on Mainsail's panel alike. Fluidd draws the extruder controls
// inside its toolhead card, so "extruder" names that card there.

const SHARED_TILES = Object.freeze({
  status: Object.freeze({ fluidd: 'printer-status-card', mainsail: 'status-panel' }),
  toolhead: Object.freeze({ fluidd: 'toolhead-card', mainsail: 'toolhead-control-panel' }),
  extruder: Object.freeze({ fluidd: 'toolhead-card', mainsail: 'extruder-control-panel' }),
  macros: Object.freeze({ fluidd: 'macros-card', mainsail: 'macros-panel' }),
  temperature: Object.freeze({ fluidd: 'temperature-card', mainsail: 'temperature-panel' }),
  camera: Object.freeze({ fluidd: 'camera-card', mainsail: 'webcam-panel' }),
  console: Object.freeze({ fluidd: 'console-card', mainsail: 'miniconsole-panel' }),
  spoolman: Object.freeze({ fluidd: 'spoolman-card', mainsail: 'spoolman-panel' }),
  mmu: Object.freeze({ fluidd: 'mmu-card', mainsail: 'mmu-panel' }),
  afc: Object.freeze({ fluidd: 'afc-card', mainsail: 'afc-panel' })
})

export function sharedTileNames () {
  return Object.keys(SHARED_TILES)
}

export function uiTileName (sharedName, uiName) {
  if (!Object.hasOwn(SHARED_TILES, sharedName)) {
    throw new Error(`Unknown shared tile "${sharedName}". Known tiles: ${sharedTileNames().join(', ')}.`)
  }
  return SHARED_TILES[sharedName][uiName]
}
