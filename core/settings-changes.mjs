// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Every settings write: saved to the Moonraker database first, then shown on the page.

import { SETTINGS_NAMESPACE, withPathValue } from './settings-store.mjs'

export function setUiPluginEnabled (board, uiPluginId, isOn) {
  return saveSetting(board, ['enabled', uiPluginId], isOn)
}

export function setCapabilityPick (board, capability, uiPluginId) {
  return saveSetting(board, ['picks', capability], uiPluginId)
}

export function setUiPluginConfig (board, uiPluginId, key, value) {
  return saveSetting(board, ['config', uiPluginId, key], value)
}

// A save that ends after a printer switch went to the old printer, so the page, which now shows
// the new one, is left as it is.
async function saveSetting (board, path, value) {
  const loadNumber = board.state.loadNumber
  await board.host.connection.postItem(SETTINGS_NAMESPACE, path.join('.'), value)
  if (board.state.loadNumber !== loadNumber) return
  board.state.settings = Object.freeze(withPathValue(board.state.settings, path, value))
}
