// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Finds the ui-plugin files of the printer the UI is connected to, and runs each one. Both go
// through the UI's own Moonraker connection, at its address and with its login, so a printer behind
// a proxy or on any port loads its ui-plugins like the printer that served the page. A file that
// fails is reported, never thrown. A ui-plugin is one `.mjs` file, or a folder whose `index.mjs` runs
// and imports the other `.mjs` files next to it.

import { linkFolder } from './folder-links.mjs'
import { withLoginToken } from './moonraker-request.mjs'

export const UI_PLUGIN_FOLDER = 'config/bespok3d/moonraker/ui-modules'
const UI_PLUGIN_EXTENSION = '.mjs'
const FOLDER_ENTRY = 'index.mjs'
// A folder ui-plugin is listed, and keyed on the board, by its name with this mark after it.
const FOLDER_MARK = '/'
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
  if (!isFolderListing(listing)) throw new Error(`The UI plugin folder ${UI_PLUGIN_FOLDER} did not answer with a file list.`)
  return [...sourceFileNames(listing), ...listing.dirs.map(entry => entry?.dirname).filter(isShownName).map(folderName => `${folderName}${FOLDER_MARK}`)]
    .sort(byFileName)
}

function isFolderListing (listing) {
  return Array.isArray(listing?.files) && Array.isArray(listing?.dirs)
}

function sourceFileNames (listing) {
  return listing.files
    .map(entry => entry?.filename)
    .filter(fileName => isShownName(fileName) && fileName.endsWith(UI_PLUGIN_EXTENSION))
}

// Moonraker lists hidden files too, such as the ._ copies a Mac leaves next to each file it writes.
function isShownName (name) {
  return typeof name === 'string' && !name.startsWith('.')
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
    return { file: fileName, module: await importUiPlugin(reader, printerUrl, fileName) }
  } catch (error) {
    return { file: fileName, error }
  }
}

function importUiPlugin (reader, printerUrl, fileName) {
  if (fileName.endsWith(FOLDER_MARK)) return importUiPluginFolder(reader, printerUrl, fileName.slice(0, -FOLDER_MARK.length))
  return readUiPluginSource(reader, printerUrl, [fileName]).then(reader.importFn)
}

// The addresses of the linked files are released once the entry has run: by then the browser has
// read every file it imports.
async function importUiPluginFolder (reader, printerUrl, folderName) {
  const sources = await readFolderSources(reader, printerUrl, folderName)
  if (!sources.has(FOLDER_ENTRY)) throw new Error(`The folder ${folderName} has no ${FOLDER_ENTRY}.`)
  const { entryText, madeUrls } = linkFolder({ folderName, sources, moduleUrls: reader.moduleUrls, entryName: FOLDER_ENTRY })
  try {
    return await reader.importFn(entryText)
  } finally {
    madeUrls.forEach(moduleUrl => reader.moduleUrls.release(moduleUrl))
  }
}

async function readFolderSources (reader, printerUrl, folderName) {
  const listing = await reader.connection.listFolder(`${UI_PLUGIN_FOLDER}/${folderName}`)
  if (!isFolderListing(listing)) throw new Error(`The folder ${folderName} did not answer with a file list.`)
  const fileNames = sourceFileNames(listing)
  const sourceTexts = await Promise.all(fileNames.map(fileName => readUiPluginSource(reader, printerUrl, [folderName, fileName])))
  return new Map(fileNames.map((fileName, index) => [fileName, sourceTexts[index]]))
}

// `filePath` is the file's path under the ui-plugin folder, one name per level. The error names the
// file, never the URL: the URL may carry a login token.
async function readUiPluginSource (reader, printerUrl, filePath) {
  const fileUrl = await uiPluginFileUrl(reader.connection, printerUrl, filePath)
  const response = await reader.fetchFn(fileUrl, { cache: 'no-store' })
  if (!response.ok) throw new Error(`The UI plugin file ${filePath.join('/')} answered ${response.status}.`)
  return response.text()
}

function uiPluginFileUrl (connection, printerUrl, filePath) {
  return withLoginToken(connection, `${printerUrl}/server/files/${UI_PLUGIN_FOLDER}/${filePath.map(encodeURIComponent).join('/')}`)
}

// The addresses a file's text is imported from in the browser.
export const browserModuleUrls = Object.freeze({
  create: function createModuleUrl (sourceText) {
    return URL.createObjectURL(new Blob([sourceText], { type: 'text/javascript' }))
  },
  release: function releaseModuleUrl (moduleUrl) {
    URL.revokeObjectURL(moduleUrl)
  }
})

// Runs the file from its text, not its URL: the browser keeps one module per URL, and a printer
// switched back to must run each ui-plugin file again, with nothing kept from its last visit.
export async function importInBrowser (sourceText) {
  const moduleUrl = browserModuleUrls.create(sourceText)
  try {
    return await import(/* @vite-ignore */ moduleUrl)
  } finally {
    browserModuleUrls.release(moduleUrl)
  }
}
