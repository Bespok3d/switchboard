// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Finds the snap-in files of the printer the UI is connected to, and runs each one. Both go
// through the UI's own Moonraker connection, at its address and with its login, so a printer behind
// a proxy or on any port loads its snap-ins like the printer that served the page. A file that
// fails is reported, never thrown.

import { withLoginToken } from './moonraker-request.mjs'

export const SNAP_IN_FOLDER = 'config/bespok3d/moonraker/ui-modules'
const SNAP_IN_EXTENSION = '.mjs'
const MISSING_FOLDER_CODE = 400
const MISSING_FOLDER_MESSAGE = 'Directory does not exist'

export function listModuleFiles (connection) {
  return connection.listFolder(SNAP_IN_FOLDER).then(snapInFileNames, emptyWhenMissing)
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

function snapInFileNames (listing) {
  if (!Array.isArray(listing?.files)) throw new Error(`The snap-in folder ${SNAP_IN_FOLDER} did not answer with a file list.`)
  return listing.files
    .map(entry => entry?.filename)
    .filter(isSnapInFileName)
    .sort(byFileName)
}

// Moonraker lists hidden files too, such as the ._ copies a Mac leaves next to each file it writes.
function isSnapInFileName (fileName) {
  return typeof fileName === 'string' && !fileName.startsWith('.') && fileName.endsWith(SNAP_IN_EXTENSION)
}

// Code-point order, not localeCompare: the load order must not depend on the browser's language.
function byFileName (fileName, otherFileName) {
  if (fileName === otherFileName) return 0
  return fileName < otherFileName ? -1 : 1
}

// `reader` holds the UI's Moonraker connection, the fetch that downloads a file and the import
// that runs a file's text.
export function importModules (reader, printerUrl, fileNames) {
  return Promise.all(fileNames.map(fileName => importSnapInFile(reader, printerUrl, fileName)))
}

async function importSnapInFile (reader, printerUrl, fileName) {
  try {
    return { file: fileName, module: await reader.importFn(await readSnapInSource(reader, printerUrl, fileName)) }
  } catch (error) {
    return { file: fileName, error }
  }
}

// The error names the file, never the URL: the URL may carry a login token.
async function readSnapInSource (reader, printerUrl, fileName) {
  const fileUrl = await snapInFileUrl(reader.connection, printerUrl, fileName)
  const response = await reader.fetchFn(fileUrl, { cache: 'no-store' })
  if (!response.ok) throw new Error(`The snap-in file ${fileName} answered ${response.status}.`)
  return response.text()
}

function snapInFileUrl (connection, printerUrl, fileName) {
  return withLoginToken(connection, `${printerUrl}/server/files/${SNAP_IN_FOLDER}/${encodeURIComponent(fileName)}`)
}

// Runs the file from its text, not its URL: the browser keeps one module per URL, and a printer
// switched back to must run each snap-in file again, with nothing kept from its last visit.
export async function importInBrowser (sourceText) {
  const moduleUrl = URL.createObjectURL(new Blob([sourceText], { type: 'text/javascript' }))
  try {
    return await import(/* @vite-ignore */ moduleUrl)
  } finally {
    URL.revokeObjectURL(moduleUrl)
  }
}
