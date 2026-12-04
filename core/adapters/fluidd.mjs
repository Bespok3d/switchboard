// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// What is Fluidd's own about tiles and settings: a tile is a dashboard card in a CollapsableCard,
// laid out in four containers, and the settings page is a section of cards under a subheader.

import { UI_PLUGIN_TILE_PREFIX, isUiPluginTileId } from '../tiles.mjs'
import { withHiddenEntries } from '../layout.mjs'
import { framedContent } from './frame.mjs'
import { fluiddSpoolman } from './fluidd-spoolman.mjs'

const TITLE_ACTIONS_SLOT = 'menu'

export const fluiddAdapter = Object.freeze({
  uiName: 'fluidd',
  tileComponentName,
  frameTile,
  settingsSection,
  fieldProps: Object.freeze({ filled: true, dense: true, hideDetails: 'auto' }),
  switchClass: 'mt-0 mb-4',
  dividerClass: '',
  spoolman: fluiddSpoolman
})

function tileComponentName (tileName) {
  return `${UI_PLUGIN_TILE_PREFIX}${tileName}-card`
}

function frameTile ({ frame, componentName, title, content, titleActions }) {
  return {
    name: componentName,
    inheritAttrs: false,
    render (createElement) {
      return createElement(frame, {
        props: { title, icon: '$cog', layoutPath: `dashboard.${componentName}`, draggable: true }
      }, framedContent(createElement, { content, titleActions }, TITLE_ACTIONS_SLOT))
    }
  }
}

function settingsSection (createElement, parts, rows) {
  return createElement('div', [
    createElement(parts.subheader, { attrs: { id: 'switchboard' } }, 'UI plugins'),
    createElement(parts.card, { props: { elevation: 5 }, class: 'mb-4' }, rows)
  ])
}

// The dashboard layout lives in the Moonraker database and outlives the ui-plugins that placed tiles
// in it. A tile whose ui-plugin is gone is hidden, and a new tile starts at the end of the first column.
export function dashboardContainers (containers, tileIds) {
  const placedIds = containers.flat().map(entry => entry.id)
  const shownContainers = containers.map(container => container.filter(entry => isShownEntry(entry, tileIds)))
  const newTiles = tileIds
    .filter(tileId => !placedIds.includes(tileId))
    .map(tileId => ({ id: tileId, enabled: true, collapsed: false }))
  return [[...(shownContainers[0] ?? []), ...newTiles], ...shownContainers.slice(1)]
}

export function containersToSave (shownContainers, placedContainers, tileIds) {
  return shownContainers.map((container, index) =>
    withHiddenEntries(container, placedContainers[index] ?? [], entry => !isShownEntry(entry, tileIds)))
}

function isShownEntry (entry, tileIds) {
  return !isUiPluginTileId(entry.id) || tileIds.includes(entry.id)
}
