// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Finds the ui-plugin files of the printer the UI is connected to, and runs each one. Both go
// through the UI's own Moonraker connection, at its address and with its login, so a printer behind
// a proxy or on any port loads its ui-plugins like the printer that served the page. A file that
// fails is reported, never thrown.

import { withLoginToken } from './moonraker-request.mjs'

export const UI_PLUGIN_FOLDER = 'config/bespok3d/moonraker/ui-modules'
const UI_PLUGIN_EXTENSION = '.mjs'
const MISSING_FOLDER_CODE = 400
const MISSING_FOLDER_MESSAGE = 'Directory does not exist'

export function listModuleFiles (connection) {
  return connection.listFolder(UI_PLUGIN_FOLDER).then(uiPluginFileNames, emptyWhenMissing)
}

// Moonraker answers a missing folder with its generic 400, so only the message tells it from a
// request it refused.
export function isMissingFolderError (error) {
  return error?.code === MISSING_FOLDER_CODE && String(error.message ?? '').startsWith(MISSING_FOLDER_MESSAGE)
}

function emptyWhenMissing (error) {
  if (isMissingFolderError(error)) return []
  throw error
}

function uiPluginFileNames (listing) {
  if (!Array.isArray(listing?.files)) throw new Error(`The UI plugin folder ${UI_PLUGIN_FOLDER} did not answer with a file list.`)
  return listing.files
    .map(entry => entry?.filename)
    .filter(isUiPluginFileName)
    .sort(byFileName)
}

// Moonraker lists hidden files too, such as the ._ copies a Mac leaves next to each file it writes.
function isUiPluginFileName (fileName) {
  return typeof fileName === 'string' && !fileName.startsWith('.') && fileName.endsWith(UI_PLUGIN_EXTENSION)
}

// Code-point order, not localeCompare: the load order must not depend on the browser's language.
function byFileName (fileName, otherFileName) {
  if (fileName === otherFileName) return 0
  return fileName < otherFileName ? -1 : 1
}

// `reader` holds the UI's Moonraker connection, the fetch that downloads a file and the import
// that runs a file's text.
export function importModules (reader, printerUrl, fileNames) {
  return Promise.all(fileNames.map(fileName => importUiPluginFile(reader, printerUrl, fileName)))
}

async function importUiPluginFile (reader, printerUrl, fileName) {
  try {
    return { file: fileName, module: await reader.importFn(await readUiPluginSource(reader, printerUrl, fileName)) }
  } catch (error) {
    return { file: fileName, error }
  }
}

// The error names the file, never the URL: the URL may carry a login token.
async function readUiPluginSource (reader, printerUrl, fileName) {
  const fileUrl = await uiPluginFileUrl(reader.connection, printerUrl, fileName)
  const response = await reader.fetchFn(fileUrl, { cache: 'no-store' })
  if (!response.ok) throw new Error(`The UI plugin file ${fileName} answered ${response.status}.`)
  return response.text()
}

function uiPluginFileUrl (connection, printerUrl, fileName) {
  return withLoginToken(connection, `${printerUrl}/server/files/${UI_PLUGIN_FOLDER}/${encodeURIComponent(fileName)}`)
}

// Runs the file from its text, not its URL: the browser keeps one module per URL, and a printer
// switched back to must run each ui-plugin file again, with nothing kept from its last visit.
export async function importInBrowser (sourceText) {
  const moduleUrl = URL.createObjectURL(new Blob([sourceText], { type: 'text/javascript' }))
  try {
    return await import(/* @vite-ignore */ moduleUrl)
  } finally {
    URL.revokeObjectURL(moduleUrl)
  }
}
