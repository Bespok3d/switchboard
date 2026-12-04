// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// What is Mainsail's own about tiles and settings: a tile is a dashboard panel in a Panel, named in
// the layout without its "-panel" suffix, and the settings page is a tab of the settings dialog.

import { UI_PLUGIN_TILE_PREFIX, isUiPluginTileId, registeredTileIds, registeredTileTitle } from '../tiles.mjs'
import { withHiddenEntries } from '../layout.mjs'
import { framedContent } from './frame.mjs'
import { mainsailSpoolman } from './mainsail-spoolman.mjs'

const PANEL_SUFFIX = '-panel'
const TITLE_ACTIONS_SLOT = 'buttons'

export const mainsailAdapter = Object.freeze({
  uiName: 'mainsail',
  tileComponentName,
  frameTile,
  settingsSection,
  fieldProps: Object.freeze({ outlined: true, dense: true, hideDetails: 'auto' }),
  switchClass: 'mt-0',
  dividerClass: 'my-2',
  spoolman: mainsailSpoolman
})

function tileComponentName (tileName) {
  return `${UI_PLUGIN_TILE_PREFIX}${tileName}${PANEL_SUFFIX}`
}

function frameTile ({ frame, componentName, title, content, titleActions }) {
  return {
    name: componentName,
    inheritAttrs: false,
    render (createElement) {
      return createElement(frame, {
        props: { title, cardClass: componentName, collapsible: true }
      }, framedContent(createElement, { content, titleActions }, TITLE_ACTIONS_SLOT))
    }
  }
}

function settingsSection (createElement, parts, rows) {
  return createElement(parts.card, { props: { flat: true } }, [createElement(parts.cardText, rows)])
}

// Mainsail offers every name of this list as a panel the user can place on the dashboard.
export function possiblePanelNames (registry) {
  return registeredTileIds(registry).map(componentName => componentName.slice(0, -PANEL_SUFFIX.length))
}

export function panelTitle (registry, panelName) {
  return registeredTileTitle(registry, `${panelName}${PANEL_SUFFIX}`)
}

export function panelsToSave (registry, shownPanels, storedPanels) {
  const panelNames = possiblePanelNames(registry)
  return withHiddenEntries(shownPanels, storedPanels ?? [], panel => isHiddenUiPluginPanel(panel, panelNames))
}

function isHiddenUiPluginPanel (panel, panelNames) {
  return isUiPluginTileId(panel?.name) && !panelNames.includes(panel.name)
}
