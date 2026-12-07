// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// A small ui-plugin to copy: a Hello page in the left menu of Fluidd and of Mainsail that shows
// what the printer is doing.

// A page shape, drawn as an SVG path on a 24 by 24 grid, as the UIs' own menu icons are.
const PAGE_ICON = 'M6 2h9l5 5v15H6Z'

export default {
  id: 'hello-page',
  title: 'Hello page',
  capabilities: [],
  uis: ['fluidd', 'mainsail'],
  minSwitchboardVersion: '0.1.0-pre.10',
  onMount (api) {
    api.addPage({ name: 'hello-page', path: 'hello', title: 'Hello', icon: PAGE_ICON, component: helloPage(api) })
  }
}

// The api rides on the component's own options, so the render function reads it from
// `this.$options` and needs no closure.
function helloPage (api) {
  return { name: 'HelloPage', helloPage: { api }, render: renderHelloPage }
}

function renderHelloPage (createElement) {
  const { api } = this.$options.helloPage
  return createElement('div', { class: 'pa-4' }, [
    createElement('h1', { class: 'text-h5 mb-2' }, 'Hello'),
    createElement('p', printStateText(api.printer))
  ])
}

// Read in the render function, so the page redraws when the print state changes.
function printStateText (printer) {
  const printState = printer.print_stats?.state
  if (!printState) return 'The printer has not said what it is doing yet.'
  return `The printer is ${printState}.`
}
