// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The switchboard: loads the ui-plugins of the printer the UI is connected to, through the UI's own
// Moonraker connection, runs the ones that are on and picked, and offers the settings page. The UI
// patch hands in everything UI-specific through `host`, and says which printer the UI is connected to.

import { createBoard } from './board.mjs'
import { start, stop } from './load.mjs'
import { createSettingsPage } from './settings-page.mjs'
import { registerGlobalParts } from './global-parts.mjs'

export { createTileRegistry, isUiPluginTileId, registeredTileIds, resolveTile } from './tiles.mjs'
export { sharedTileNames } from './tile-map.mjs'
export { fluiddAdapter, containersToSave, dashboardContainers } from './adapters/fluidd.mjs'
export { mainsailAdapter, panelTitle, panelsToSave, possiblePanelNames } from './adapters/mainsail.mjs'
export { uncachedListParams, uncachedObjects } from './uncached-request.mjs'
export { withFilamentWeights } from './filament-weights.mjs'
export { isMissingFolderError } from './loader.mjs'
export { componentsByFileName } from './global-parts.mjs'
export { showsAfcPanel } from './afc-panel.mjs'
export { PAGE_ROUTE_NAME, PAGE_ROUTE_PATH, createPageView, pageAddress, registeredPages } from './pages.mjs'

export function createSwitchboard (host) {
  registerGlobalParts(host.vue, host.globalParts)
  const board = createBoard(host)
  return Object.freeze({
    state: board.state,
    start: printerUrl => start(board, printerUrl),
    stop: () => stop(board),
    settingsPage: createSettingsPage(board)
  })
}
