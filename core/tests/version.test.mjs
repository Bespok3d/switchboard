// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SWITCHBOARD_VERSION, compareVersions, isVersionText } from '../version.mjs'

// Each version comes before the next one, as semver orders them.
const VERSIONS_IN_ORDER = [
  '0.0.0',
  '0.1.0-alpha',
  '0.1.0-alpha.1',
  '0.1.0-alpha.beta',
  '0.1.0-beta',
  '0.1.0-beta.2',
  '0.1.0-beta.11',
  '0.1.0-pre.4',
  '0.1.0-pre.10',
  '0.1.0-rc.1',
  '0.1.0',
  '0.2.0',
  '0.10.0',
  '1.0.0'
]

test('the version in the code is the version in package.json', () => {
  const packageJson = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))
  assert.equal(SWITCHBOARD_VERSION, packageJson.version)
})

test('versions sort the way semver orders them', () => {
  VERSIONS_IN_ORDER.slice(1).forEach(function checkPair (laterVersion, place) {
    const earlierVersion = VERSIONS_IN_ORDER[place]
    assert.equal(compareVersions(earlierVersion, laterVersion), -1, `${earlierVersion} before ${laterVersion}`)
    assert.equal(compareVersions(laterVersion, earlierVersion), 1, `${laterVersion} after ${earlierVersion}`)
  })
})

test('a version equals itself', () => {
  VERSIONS_IN_ORDER.forEach(function checkSelf (version) {
    assert.equal(compareVersions(version, version), 0)
  })
})

test('only a semver version is a version', () => {
  assert.ok(isVersionText('0.1.0-pre.6'))
  assert.ok(isVersionText('1.2.3'))
  const notVersions = [undefined, 1, '1.2', 'v1.2.3', '1.2.3-', '1.2.3-pre..1', '1.2.3+build', '>=1.2.3', '01.2.3', '1.02.3', '1.2.3-pre.01']
  assert.deepEqual(notVersions.filter(isVersionText), [])
})
