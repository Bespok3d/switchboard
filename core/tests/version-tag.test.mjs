// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Each series tags the version the UI shows with -bespok3d, so a Switchboard build is told apart
// from vanilla. Mainsail's own version plugin reads npm's environment, which build.sh's direct vite
// run does not have, so it showed v0.0.0: the series must define the version from package.json.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const FLUIDD_TAGGED_VERSION = /^\+\s*'import\.meta\.env\.VERSION': JSON\.stringify\(`\$\{packageJson\.version\}-bespok3d`\)/m
const MAINSAIL_TAGGED_VERSION = /^\+\s*'import\.meta\.env\.PACKAGE_VERSION': JSON\.stringify\(`\$\{version\}-bespok3d`\)/m
const MAINSAIL_VERSION_FROM_PACKAGE_JSON = /^\+import \{ version \} from '\.\/package\.json'$/m
const MAINSAIL_NPM_VERSION_PLUGIN = /^\+.*\bversion\(\),?$/m

function seriesText (ui) {
  const patchesFolder = new URL(`../../${ui}/patches/`, import.meta.url)
  return readdirSync(patchesFolder)
    .filter(patchName => patchName.endsWith('.patch'))
    .map(patchName => readFileSync(new URL(patchName, patchesFolder), 'utf8'))
    .join('\n')
}

test('the Fluidd series tags the version -bespok3d', () => {
  assert.match(seriesText('fluidd'), FLUIDD_TAGGED_VERSION)
})

test('the Mainsail series tags the version -bespok3d, read from package.json', () => {
  const mainsailSeries = seriesText('mainsail')
  assert.match(mainsailSeries, MAINSAIL_TAGGED_VERSION)
  assert.match(mainsailSeries, MAINSAIL_VERSION_FROM_PACKAGE_JSON)
  assert.doesNotMatch(mainsailSeries, MAINSAIL_NPM_VERSION_PLUGIN)
})
