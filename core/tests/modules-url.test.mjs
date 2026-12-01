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

test('a printer reached through a web server on another path serves its snap-ins under that path', () => {
  assert.equal(printerModulesUrl('http://proxy.local/second-printer', PAGE_URL), 'http://proxy.local/second-printer/ui-modules/')
  assert.equal(printerModulesUrl('http://proxy.local:8080/second-printer/', PAGE_URL), 'http://proxy.local:8080/second-printer/ui-modules/')
  assert.equal(printerModulesUrl('http://proxy.local/first-printer', 'http://proxy.local/first-printer/#/'), 'http://proxy.local/first-printer/ui-modules/')
})

test('Mainsail\'s address without a scheme takes the page\'s scheme, like Mainsail\'s own requests', () => {
  assert.equal(printerModulesUrl('//second-printer.local:8080/sub', 'https://first-printer.local/'), 'https://second-printer.local:8080/sub/ui-modules/')
  assert.equal(printerModulesUrl('//second-printer.local', 'http://first-printer.local/'), 'http://second-printer.local/ui-modules/')
})

test('the page\'s own printer keeps the page\'s address on any Moonraker port, with or without a scheme', () => {
  assert.equal(printerModulesUrl('http://printer.local:7126', 'http://printer.local/'), 'http://printer.local/ui-modules/')
  assert.equal(printerModulesUrl('//printer.local:7125', 'https://printer.local/'), 'https://printer.local/ui-modules/')
})

test('another printer reached on either Moonraker port serves its web UI on the default web port', () => {
  assert.equal(printerModulesUrl('//other.local:7130', 'http://first.local/'), 'http://other.local/ui-modules/')
})
