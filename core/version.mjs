// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The Switchboard version a UI was built with, and how two versions compare. A ui-plugin names the
// oldest Switchboard it runs on, so the loader has to tell which of two versions came first.

// Kept equal to package.json by a test: the loader runs inside the UI's bundle, where package.json
// is not there to read.
export const SWITCHBOARD_VERSION = '0.1.0-pre.10'

// The semver.org grammar without build metadata: no leading zeros, so each version has one spelling.
const VERSION_FORMAT = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?$/
const NUMERIC_IDENTIFIER = /^\d+$/

export function isVersionText (candidate) {
  return typeof candidate === 'string' && VERSION_FORMAT.test(candidate)
}

// Semver precedence as -1, 0 or 1. Both versions must pass isVersionText.
export function compareVersions (leftVersion, rightVersion) {
  const left = parseVersion(leftVersion)
  const right = parseVersion(rightVersion)
  return compareReleases(left.release, right.release) || comparePrereleases(left.prerelease, right.prerelease)
}

function parseVersion (versionText) {
  const [, major, minor, patch, prerelease] = VERSION_FORMAT.exec(versionText)
  return { release: [major, minor, patch].map(Number), prerelease: prerelease?.split('.') ?? [] }
}

function compareReleases (leftRelease, rightRelease) {
  const differing = leftRelease.findIndex((releaseNumber, place) => releaseNumber !== rightRelease[place])
  return differing === -1 ? 0 : Math.sign(leftRelease[differing] - rightRelease[differing])
}

function comparePrereleases (leftPrerelease, rightPrerelease) {
  if (leftPrerelease.length === 0 || rightPrerelease.length === 0) return Math.sign(rightPrerelease.length - leftPrerelease.length)
  const differing = leftPrerelease.findIndex((identifier, place) => identifier !== rightPrerelease[place])
  if (differing === -1) return Math.sign(leftPrerelease.length - rightPrerelease.length)
  if (differing >= rightPrerelease.length) return 1
  return compareIdentifiers(leftPrerelease[differing], rightPrerelease[differing])
}

function compareIdentifiers (leftIdentifier, rightIdentifier) {
  const leftIsNumber = NUMERIC_IDENTIFIER.test(leftIdentifier)
  const rightIsNumber = NUMERIC_IDENTIFIER.test(rightIdentifier)
  if (leftIsNumber && rightIsNumber) return Math.sign(Number(leftIdentifier) - Number(rightIdentifier))
  if (leftIsNumber !== rightIsNumber) return leftIsNumber ? -1 : 1
  return leftIdentifier < rightIdentifier ? -1 : 1
}
