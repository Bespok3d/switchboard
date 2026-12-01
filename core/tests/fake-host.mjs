// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// A host without a browser: the snap-in folder, the Moonraker database and the UI parts are plain
// objects, so the tests run the real switchboard core end to end in node.

import { createTileRegistry } from '../tiles.mjs'
import { withPathValue } from '../settings-store.mjs'

export const MODULES_URL = 'http://printer.local/ui-modules/'

export const plainVue = Object.freeze({ observable: state => state })

export const fakeParts = Object.freeze({
  row: 'row',
  switch: 'switch',
  select: 'select',
  textField: 'text-field',
  divider: 'divider',
  subheader: 'subheader',
  card: 'card',
  cardText: 'card-text'
})

// Builds a virtual node like Vue's createElement, including its "children instead of data" form.
export function createElement (tag, dataOrChildren, children) {
  if (Array.isArray(dataOrChildren) || typeof dataOrChildren === 'string') {
    return { tag, data: {}, children: dataOrChildren }
  }
  return { tag, data: dataOrChildren ?? {}, children: children ?? [] }
}

export function fakeDatabase (namespaces = {}) {
  const database = { namespaces: structuredClone(namespaces), writes: [] }
  return Object.assign(database, {
    getItem: async function getItem (namespace) {
      if (!Object.hasOwn(database.namespaces, namespace)) throw { code: -32601, message: `Namespace '${namespace}' not found` }
      return { namespace, key: null, value: structuredClone(database.namespaces[namespace]) }
    },
    postItem: async function postItem (namespace, key, value) {
      database.writes.push({ namespace, key, value })
      database.namespaces[namespace] = withPathValue(database.namespaces[namespace] ?? {}, key.split('.'), value)
      return { namespace, key, value }
    },
    gcodeScript: async function gcodeScript (script) {
      database.writes.push({ gcode: script })
      return 'ok'
    }
  })
}

// `snapInFiles` maps a file name to its module, or to an Error the import throws. They are the
// files of the printer at MODULES_URL; `filesByPrinter` maps more printers' snap-in folder URLs to
// their files, so a test switches between printers. `requests` lists every URL fetched or imported.
export function fakeHost ({ adapter, snapInFiles = {}, filesByPrinter = {}, database = fakeDatabase(), printer = {} }) {
  const notices = []
  const requests = []
  const printers = { [MODULES_URL]: snapInFiles, ...filesByPrinter }
  return {
    vue: plainVue,
    registry: createTileRegistry(plainVue, adapter),
    connection: database,
    notify: function notify (message, kind) { notices.push({ message, kind }) },
    notices,
    requests,
    printerState: () => printer,
    frames: { tile: 'frame' },
    parts: fakeParts,
    fetch: async function fetchListing (modulesUrl) {
      requests.push(modulesUrl)
      if (!Object.hasOwn(printers, modulesUrl)) return { status: 404, ok: false }
      const listing = Object.keys(printers[modulesUrl]).map(name => ({ name, type: 'file', mtime: 'Mon, 01 Dec 2026 10:00:00 GMT' }))
      return { status: 200, ok: true, json: async () => listing }
    },
    importModule: async function importModule (moduleUrl) {
      requests.push(moduleUrl)
      const fileUrl = new URL(moduleUrl)
      const file = decodeURIComponent(fileUrl.pathname.split('/').pop())
      const snapInFile = printers[new URL('.', fileUrl).href]?.[file]
      if (snapInFile instanceof Error) throw snapInFile
      return snapInFile
    }
  }
}

export function snapInModule (snapIn) {
  return { default: { capabilities: [], uis: ['fluidd', 'mainsail'], ...snapIn } }
}

// The setups that ran, in order, so a test reads the load order back.
export function setupLog () {
  const ranIds = []
  return {
    ranIds,
    setupFor: snapInId => async function recordSetup () { ranIds.push(snapInId) }
  }
}

// Every node of a rendered tree, flattened, so a test finds the controls it cares about.
export function allNodes (node) {
  if (typeof node !== 'object' || node === null) return []
  const children = Array.isArray(node.children) ? node.children : []
  return [node, ...children.flatMap(allNodes)]
}
