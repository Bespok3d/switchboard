// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { showsAfcPanel } from '../index.mjs'

test('a printer without an AFC object shows no AFC panel', () => {
  assert.equal(showsAfcPanel(undefined), false)
  assert.equal(showsAfcPanel(null), false)
})

test('a real AFC object shows the AFC panel', () => {
  assert.equal(showsAfcPanel({ lanes: ['lane1'], units: ['Turtle_1'] }), true)
})

test('an AFC object that asks to hide the panel hides it', () => {
  assert.equal(showsAfcPanel({ lanes: ['E0'], hide_afc_panel: true }), false)
})

test('only a true flag hides the panel', () => {
  assert.equal(showsAfcPanel({ hide_afc_panel: false }), true)
  assert.equal(showsAfcPanel({ hide_afc_panel: 'yes' }), true)
})
