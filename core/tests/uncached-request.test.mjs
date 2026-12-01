// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { uncachedListParams, uncachedObjects } from '../index.mjs'

const UNKNOWN_OBJECT_NAME = /^switchboard_uncached_[0-9a-z]+$/

function addedObjectNames (askedObjects, sentObjects) {
  return Object.keys(sentObjects).filter((objectName) => !Object.hasOwn(askedObjects, objectName))
}

test('a subscribe keeps every object asked for and adds one unknown object', () => {
  const askedObjects = { configfile: null, extruder: ['temperature'] }
  const sentObjects = uncachedObjects(askedObjects)
  const [unknownObject, ...others] = addedObjectNames(askedObjects, sentObjects)
  assert.deepEqual(others, [])
  assert.match(unknownObject, UNKNOWN_OBJECT_NAME)
  assert.equal(sentObjects[unknownObject], null)
  assert.deepEqual(sentObjects.extruder, ['temperature'])
  assert.equal(sentObjects.configfile, null)
})

test('the objects asked for are not changed', () => {
  const askedObjects = { configfile: null }
  uncachedObjects(askedObjects)
  assert.deepEqual(askedObjects, { configfile: null })
})

test('every call names a new unknown object, so the connection\'s own last request never covers it', () => {
  const askedObjects = { configfile: null }
  const firstName = addedObjectNames(askedObjects, uncachedObjects(askedObjects))[0]
  const secondName = addedObjectNames(askedObjects, uncachedObjects(askedObjects))[0]
  assert.notEqual(firstName, secondName)
})

test('the object list gets one unknown parameter, new on every call', () => {
  const firstParams = uncachedListParams()
  const secondParams = uncachedListParams()
  assert.equal(Object.keys(firstParams).length, 1)
  assert.match(Object.keys(firstParams)[0], UNKNOWN_OBJECT_NAME)
  assert.equal(Object.values(firstParams)[0], null)
  assert.notDeepEqual(firstParams, secondParams)
})
