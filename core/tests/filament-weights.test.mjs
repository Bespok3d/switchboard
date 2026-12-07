// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// A G-code file from Snapmaker's Moonraker gets the per-tool weights the AFC print screens read.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { withFilamentWeights } from '../index.mjs'

const snapmakerFile = Object.freeze({ filename: 'cube.gcode', filament_weight: [2.61, 1.35, 0, 0.97] })

test('a Snapmaker file gets its per-tool weights under the mainline name', () => {
  assert.deepEqual(withFilamentWeights(snapmakerFile).filament_weights, [2.61, 1.35, 0, 0.97])
  assert.equal(withFilamentWeights(snapmakerFile).filename, 'cube.gcode')
})

test('the file metadata handed in is not changed', () => {
  withFilamentWeights(snapmakerFile)
  assert.equal(Object.hasOwn(snapmakerFile, 'filament_weights'), false)
})

test('a mainline file keeps its own per-tool weights', () => {
  const mainlineFile = { filename: 'cube.gcode', filament_weights: [1, 2], filament_weight: [9, 9] }
  assert.equal(withFilamentWeights(mainlineFile), mainlineFile)
})

test('a file with no per-tool weights gets none', () => {
  const plainFile = { filename: 'cube.gcode', size: 10 }
  assert.equal(withFilamentWeights(plainFile), plainFile)
  assert.equal(Object.hasOwn(withFilamentWeights(plainFile), 'filament_weights'), false)
})
