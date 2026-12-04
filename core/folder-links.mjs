// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Links the files of a folder ui-plugin to each other. Each file runs from its text, not from an
// address, so a `./name.mjs` import in it has no folder to resolve against. Each such import is
// rewritten to the address of that file's own linked text, the imported files first. A file
// imported twice gets one address, so it runs once.

// A static import or re-export of a file next to it: `from './name.mjs'` or `import './name.mjs'`.
const SIBLING_IMPORT = /(\bfrom\s*|\bimport\s*)(['"])\.\/([^'"/\\]+\.mjs)\2/g
// Any other relative import, static or `import()`, left after linking: it has no folder to resolve
// against, so it is refused here, naming the file, before the browser fails on it with no name.
const UNLINKED_IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*)(['"])(\.{1,2}\/[^'"]*)\1/

// `sources` maps each file name of the folder to its text. `moduleUrls.create(text)` gives an
// address the browser imports that text from. Returns the entry file's linked text and every
// address made, for the caller to release once the entry has run. When linking fails, the addresses
// made so far are released here.
export function linkFolder ({ folderName, sources, moduleUrls, entryName }) {
  const folder = { folderName, sources, moduleUrls, linkedUrls: new Map() }
  try {
    return { entryText: linkedText(folder, entryName, []), madeUrls: [...folder.linkedUrls.values()] }
  } catch (error) {
    folder.linkedUrls.forEach(moduleUrl => moduleUrls.release(moduleUrl))
    throw error
  }
}

function linkedText (folder, fileName, importChain) {
  const fileChain = [...importChain, fileName]
  const fileText = folder.sources.get(fileName).replace(SIBLING_IMPORT, (statement, keyword, quote, siblingName) =>
    `${keyword}${quote}${siblingUrl(folder, siblingName, fileChain)}${quote}`)
  const unlinkedImport = fileText.match(UNLINKED_IMPORT)
  if (unlinkedImport) throw new Error(`${fileName} imports ${unlinkedImport[2]}: a file can only import the .mjs files next to it, as ./<file name>.mjs.`)
  return fileText
}

// The imported file is linked before the file that imports it, so two files that import each other,
// directly or through others, can never both be linked.
function siblingUrl (folder, siblingName, importChain) {
  if (importChain.includes(siblingName)) throw new Error(importLoopMessage(importChain, siblingName))
  if (!folder.sources.has(siblingName)) throw new Error(`${importChain.at(-1)} imports ./${siblingName}, which is not in the folder ${folder.folderName}.`)
  if (!folder.linkedUrls.has(siblingName)) folder.linkedUrls.set(siblingName, folder.moduleUrls.create(linkedText(folder, siblingName, importChain)))
  return folder.linkedUrls.get(siblingName)
}

function importLoopMessage (importChain, siblingName) {
  const loop = [...importChain.slice(importChain.indexOf(siblingName)), siblingName]
  return `Its files import each other in a loop: ${loop.join(' imports ')}.`
}
