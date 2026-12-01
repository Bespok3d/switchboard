// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The switchboard: loads the snap-ins from the connected printer's /ui-modules/, runs the ones that
// are on and picked, and offers the settings page. The UI patch hands in everything UI-specific
// through `host`, and says which printer the UI is connected to.

import { createBoard } from './board.mjs'
import { start, stop } from './load.mjs'
import { createSettingsPage } from './settings-page.mjs'

export { createTileRegistry, isSnapInTileId, registeredTileIds, resolveTile } from './tiles.mjs'
export { sharedTileNames } from './tile-map.mjs'
export { fluiddAdapter, containersToSave, dashboardContainers } from './adapters/fluidd.mjs'
export { mainsailAdapter, panelTitle, panelsToSave, possiblePanelNames } from './adapters/mainsail.mjs'
export { uncachedListParams, uncachedObjects } from './uncached-request.mjs'
export { printerModulesUrl } from './modules-url.mjs'

export function createSwitchboard (host) {
  const board = createBoard(host)
  return Object.freeze({
    state: board.state,
    start: modulesUrl => start(board, modulesUrl),
    stop: () => stop(board),
    settingsPage: createSettingsPage(board)
  })
}
