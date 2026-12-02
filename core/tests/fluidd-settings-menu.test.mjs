// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Fluidd's settings menu is a fixed list of links to section ids, separate from the page. The Fluidd
// series adds a link to the UI plugins section, so it must point at the id that section renders.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createSwitchboard, fluiddAdapter } from '../index.mjs'
import { PRINTER_URL, allNodes, createElement, fakeHost } from './fake-host.mjs'

const FLUIDD_PATCHES = new URL('../../fluidd/patches/', import.meta.url)
const MENU_FILE_DIFF = 'a/src/components/layout/AppSettingsNav.vue'
const ADDED_MENU_LINK = /^\+.*hash: '#([\w-]+)'/gm
const REMOVED_MENU_LINK = /^-.*hash: '#([\w-]+)'/gm

function menuDiffs () {
  return readdirSync(FLUIDD_PATCHES)
    .filter(patchName => patchName.endsWith('.patch'))
    .flatMap(patchName => readFileSync(new URL(patchName, FLUIDD_PATCHES), 'utf8').split(/^diff --git /m))
    .filter(fileDiff => fileDiff.startsWith(MENU_FILE_DIFF))
    .join('\n')
}

function linkHashes (menuDiff, linkLine) {
  return [...menuDiff.matchAll(linkLine)].map(linkMatch => linkMatch[1])
}

function withoutOneOf (remainingHashes, removedHash) {
  const removedAt = remainingHashes.indexOf(removedHash)
  return removedAt === -1 ? remainingHashes : remainingHashes.toSpliced(removedAt, 1)
}

// An edited link, such as Fluidd's last entry gaining a comma, is one removed and one added line.
function addedMenuLinks () {
  const menuDiff = menuDiffs()
  return linkHashes(menuDiff, REMOVED_MENU_LINK).reduce(withoutOneOf, linkHashes(menuDiff, ADDED_MENU_LINK))
}

async function sectionIds () {
  const switchboard = createSwitchboard(fakeHost({ adapter: fluiddAdapter, uiPluginFiles: {} }))
  await switchboard.start(PRINTER_URL)
  return allNodes(switchboard.settingsPage.render(createElement))
    .filter(node => node.tag === 'subheader')
    .map(node => node.data.attrs?.id)
}

test('the Fluidd settings menu links to the id of the UI plugins section', async () => {
  assert.deepEqual(addedMenuLinks(), await sectionIds())
})
