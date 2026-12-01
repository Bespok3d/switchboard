// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The patch series import names from @bespok3d/switchboard. A name the package does not export, or
// that index.d.mts does not declare, only breaks when a UI is built, so check it here.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import * as switchboardPackage from '../index.mjs'

const REPO_ROOT = new URL('../../', import.meta.url)
const PACKAGE_IMPORT = /import \{([^}]+)\} from '@bespok3d\/switchboard'/g
const DECLARED_EXPORT = /^export (?:const|function) (\w+)/gm

function patchTexts (uiName) {
  const patchFolder = new URL(`${uiName}/patches/`, REPO_ROOT)
  return readdirSync(patchFolder).map(patchName => readFileSync(new URL(patchName, patchFolder), 'utf8'))
}

function importedNames (patchText) {
  return [...patchText.matchAll(PACKAGE_IMPORT)]
    .flatMap(importMatch => importMatch[1].split(','))
    .map(importedName => importedName.trim())
}

function seriesImportedNames () {
  return [...new Set(['fluidd', 'mainsail'].flatMap(patchTexts).flatMap(importedNames))]
}

function declaredNames () {
  const declarations = readFileSync(new URL('core/index.d.mts', REPO_ROOT), 'utf8')
  return [...declarations.matchAll(DECLARED_EXPORT)].map(declarationMatch => declarationMatch[1])
}

test('the patch series import names from the package', () => {
  assert.ok(seriesImportedNames().includes('createSwitchboard'))
})

test('every name the patch series import is exported by the package', () => {
  const missingNames = seriesImportedNames().filter(importedName => !(importedName in switchboardPackage))
  assert.deepEqual(missingNames, [])
})

test('every name the patch series import is declared in index.d.mts', () => {
  const declared = declaredNames()
  const undeclaredNames = seriesImportedNames().filter(importedName => !declared.includes(importedName))
  assert.deepEqual(undeclaredNames, [])
})
