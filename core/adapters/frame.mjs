// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// What a tile frame holds: the tile's content, and its title actions in the frame's own title-bar slot.

export function framedContent (createElement, { content, titleActions }, titleSlot) {
  const contentNode = createElement(content)
  if (!titleActions) return [contentNode]
  return [contentNode, createElement(titleActions, { slot: titleSlot })]
}
