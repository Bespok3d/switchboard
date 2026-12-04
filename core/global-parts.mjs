// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// A ui-plugin draws with render functions, and the UIs ship Vue without its template compiler, so a
// tag like 'v-btn' or 'app-btn' reaches a component only when the UI registered it by name. The UI
// patch hands in the parts it has, and they are registered once, before any ui-plugin mounts.

// A name the UI already registered keeps the UI's own part.
export function registerGlobalParts (vue, globalParts = {}) {
  registerMissing(vue, 'component', globalParts.components)
  registerMissing(vue, 'directive', globalParts.directives)
}

function registerMissing (vue, assetKind, partsByName = {}) {
  Object.entries(partsByName)
    .filter(([name]) => !vue[assetKind](name))
    .forEach(([name, part]) => vue[assetKind](name, part))
}

// A glob of the UI's component files keys each one by its path, and a tag names it by its file
// name. When two files share a name the tag cannot tell them apart, so neither is registered.
export function componentsByFileName (componentsByPath) {
  const namedComponents = Object.entries(componentsByPath).map(([path, component]) => [fileBaseName(path), component])
  const names = namedComponents.map(([name]) => name)
  return Object.fromEntries(namedComponents.filter(([name]) => names.indexOf(name) === names.lastIndexOf(name)))
}

function fileBaseName (path) {
  return path.split('/').pop().replace(/\.[^.]+$/, '')
}
