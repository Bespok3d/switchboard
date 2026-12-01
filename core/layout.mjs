// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Both UIs save only the dashboard entries they show. The stored entries of ui-plugins that are off,
// failed or not loaded yet go back in at their old place first, or they would lose it for good.

export function withHiddenEntries (shownEntries, storedEntries, isHidden) {
  return storedEntries
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => isHidden(entry))
    .reduce(insertAtStoredIndex, shownEntries)
}

function insertAtStoredIndex (column, { entry, index }) {
  return [...column.slice(0, index), entry, ...column.slice(index)]
}
