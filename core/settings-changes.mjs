// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Every settings write: saved to the Moonraker database first, then shown on the page.

import { SETTINGS_NAMESPACE, withPathValue } from './settings-store.mjs'

export function setSnapInEnabled (board, snapInId, isOn) {
  return saveSetting(board, ['enabled', snapInId], isOn)
}

export function setCapabilityPick (board, capability, snapInId) {
  return saveSetting(board, ['picks', capability], snapInId)
}

export function setSnapInConfig (board, snapInId, key, value) {
  return saveSetting(board, ['config', snapInId, key], value)
}

async function saveSetting (board, path, value) {
  await board.host.connection.postItem(SETTINGS_NAMESPACE, path.join('.'), value)
  board.state.settings = Object.freeze(withPathValue(board.state.settings, path, value))
}
