// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { printerModulesUrl } from '../index.mjs'

const PAGE_URL = 'http://first-printer.local/#/'

test('the page\'s own printer serves its snap-ins from the page\'s origin, whichever port Moonraker is on', () => {
  assert.equal(printerModulesUrl('http://first-printer.local', PAGE_URL), 'http://first-printer.local/ui-modules/')
  assert.equal(printerModulesUrl('http://first-printer.local:7125', PAGE_URL), 'http://first-printer.local/ui-modules/')
  assert.equal(printerModulesUrl('http://localhost:7125', 'http://localhost:8080/'), 'http://localhost:8080/ui-modules/')
})

test('another printer serves its snap-ins from its own web server', () => {
  assert.equal(printerModulesUrl('http://second-printer.local', PAGE_URL), 'http://second-printer.local/ui-modules/')
  assert.equal(printerModulesUrl('http://second-printer.local:8080', PAGE_URL), 'http://second-printer.local:8080/ui-modules/')
})

test('another printer reached on Moonraker\'s default port serves its snap-ins on the default web port', () => {
  assert.equal(printerModulesUrl('http://second-printer.local:7125', PAGE_URL), 'http://second-printer.local/ui-modules/')
  assert.equal(printerModulesUrl('https://second-printer.local:7130', PAGE_URL), 'https://second-printer.local/ui-modules/')
})
