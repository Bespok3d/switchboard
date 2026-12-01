// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Finds the snap-in files in /ui-modules/ through the web server's JSON directory listing, and
// imports each one. A file that fails to import is reported, never thrown.

const SNAP_IN_EXTENSION = '.mjs'
const MISSING_FOLDER_STATUS = 404

export async function listModuleFiles (fetchFn, modulesUrl) {
  const response = await fetchFn(modulesUrl, { cache: 'no-store' })
  if (response.status === MISSING_FOLDER_STATUS) return []
  if (!response.ok) throw new Error(`The snap-in folder ${modulesUrl} answered ${response.status}.`)

  const listing = await response.json()
  if (!Array.isArray(listing)) throw new Error(`The snap-in folder ${modulesUrl} did not answer with a file list.`)

  return listing
    .filter(isSnapInFile)
    .map(entry => ({ name: entry.name, mtime: String(entry.mtime ?? '') }))
    .sort(byFileName)
}

// Code-point order, not localeCompare: the load order must not depend on the browser's language.
function byFileName (fileEntry, otherFileEntry) {
  if (fileEntry.name === otherFileEntry.name) return 0
  return fileEntry.name < otherFileEntry.name ? -1 : 1
}

// The file's change time goes in the URL, so the browser fetches a snap-in again after an update
// and keeps its cached copy otherwise. The load number goes in too: the browser keeps one module
// per URL, and a printer switched back to must run each snap-in file again, with nothing kept from
// its last visit.
export function importModules (importFn, modulesUrl, entries, loadNumber) {
  return Promise.all(entries.map(async function importEntry (entry) {
    const query = `v=${encodeURIComponent(entry.mtime)}&load=${loadNumber}`
    const moduleUrl = new URL(`${encodeURIComponent(entry.name)}?${query}`, modulesUrl).href
    try {
      return { file: entry.name, module: await importFn(moduleUrl) }
    } catch (error) {
      return { file: entry.name, error }
    }
  }))
}

export function importInBrowser (moduleUrl) {
  return import(/* @vite-ignore */ moduleUrl)
}

function isSnapInFile (entry) {
  return entry?.type === 'file' && typeof entry.name === 'string' && entry.name.endsWith(SNAP_IN_EXTENSION)
}
