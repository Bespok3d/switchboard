// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// A host without a browser: the printers' ui-plugin files, the Moonraker database and the UI parts are
// plain objects, so the tests run the real switchboard core end to end in node.

import { createTileRegistry } from '../tiles.mjs'
import { withPathValue } from '../settings-store.mjs'
import { UI_PLUGIN_FOLDER } from '../loader.mjs'
import { SWITCHBOARD_VERSION } from '../version.mjs'

export const PRINTER_URL = 'http://printer.local:7125'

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

// `uiPluginFiles` maps a file name to its module, or to an Error the import throws. They are the
// files of the printer at PRINTER_URL; `filesByPrinter` maps more printers' Moonraker addresses to
// their files. `connected.printerUrl` is the printer the UI's connection talks to, so a test
// switches printers by changing it. `requests` lists every folder listed, file fetched and module
// imported, with the printer each went to.
export function fakeHost ({
  adapter,
  uiPluginFiles = {},
  filesByPrinter = {},
  database = fakeDatabase(),
  printer = {},
  connected = { printerUrl: PRINTER_URL },
  requestToken = null
}) {
  const notices = []
  const requests = []
  const printers = { [PRINTER_URL]: uiPluginFiles, ...filesByPrinter }
  return {
    vue: plainVue,
    registry: createTileRegistry(plainVue, adapter),
    connection: {
      getItem: (...request) => database.getItem(...request),
      postItem: (...request) => database.postItem(...request),
      gcodeScript: script => database.gcodeScript(script),
      listFolder: async function listFolder (path) {
        requests.push({ printerUrl: connected.printerUrl, action: 'list', path })
        if (!Object.hasOwn(printers, connected.printerUrl)) throw { code: 400, message: `Directory does not exist (${path})` }
        return { dirs: [], files: Object.keys(printers[connected.printerUrl]).map(listedFile) }
      },
      requestToken: async () => requestToken
    },
    connected,
    database,
    notify: function notify (message, kind) { notices.push({ message, kind }) },
    notices,
    requests,
    printerState: () => printer,
    frames: { tile: 'frame' },
    parts: fakeParts,
    fetch: async function fetchFile (fileUrl) {
      const { printerUrl, file } = uiPluginFileOf(fileUrl)
      requests.push({ printerUrl, action: 'fetch', file, url: fileUrl })
      if (!Object.hasOwn(printers[printerUrl] ?? {}, file)) return { ok: false, status: 404 }
      return { ok: true, status: 200, text: async () => fileUrl }
    },
    // The fake file's text is its own URL, so the import knows which printer's file it runs.
    importSource: async function importSource (sourceText) {
      const { printerUrl, file } = uiPluginFileOf(sourceText)
      requests.push({ printerUrl, action: 'import', file })
      const uiPluginFile = printers[printerUrl][file]
      if (uiPluginFile instanceof Error) throw uiPluginFile
      return uiPluginFile
    }
  }
}

// The same host with another folder listing, so a test makes the listing fail or wait.
export function withListFolder (host, listFolder) {
  return { ...host, connection: { ...host.connection, listFolder } }
}

function listedFile (filename) {
  return { filename, modified: 1764583200, size: 100, permissions: 'rw' }
}

function uiPluginFileOf (fileUrl) {
  const [printerUrl, filePart] = fileUrl.split(`/server/files/${UI_PLUGIN_FOLDER}/`)
  return { printerUrl, file: decodeURIComponent(filePart.split('?')[0]) }
}

export function uiPluginModule (uiPlugin) {
  return oldUiPluginModule({ minSwitchboardVersion: SWITCHBOARD_VERSION, ...uiPlugin })
}

// A file written before ui-plugins named the Switchboard they need.
export function oldUiPluginModule (uiPlugin) {
  return { default: { capabilities: [], uis: ['fluidd', 'mainsail'], ...uiPlugin } }
}

// The onMounts that ran, in order, so a test reads the load order back.
export function mountLog () {
  const ranIds = []
  return {
    ranIds,
    mountFor: uiPluginId => async function recordMount () { ranIds.push(uiPluginId) }
  }
}

// Every node of a rendered tree, flattened, so a test finds the controls it cares about.
export function allNodes (node) {
  if (typeof node !== 'object' || node === null) return []
  const children = Array.isArray(node.children) ? node.children : []
  return [node, ...children.flatMap(allNodes)]
}
