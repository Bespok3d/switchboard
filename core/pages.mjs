// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The pages ui-plugins add. Each has an entry in the UI's left menu and is drawn at
// /ui-plugins/<path>. One route serves every page, because vue-router 3 cannot take a route away:
// the route stays, and the view draws the page only while its ui-plugin is on the page.

export const PAGE_ROUTE_NAME = 'switchboard-page'
export const PAGE_ROUTE_PATH = '/ui-plugins/:pagePath'

export function pageAddress (page) {
  return `/ui-plugins/${page.path}`
}

// Entries are frozen so Vue never walks into the components they carry and makes them reactive.
export function registerPage (registry, page) {
  const taken = registry.state.pages.find(entry => entry.path === page.path || entry.name === page.name)
  if (taken) {
    throw new Error(`The page "${taken.name}" at "${taken.path}" is already added by the UI plugin ${taken.uiPluginId}.`)
  }
  registry.state.pages = [...registry.state.pages, Object.freeze({ ...page })]
}

export function registeredPages (registry) {
  return registry.state.pages
}

// The registry rides on the component's own options, so the render function reads it from
// `this.$options` and needs no closure. It reads the live page list, so a page shows once its
// ui-plugin mounts, even when the user opened its address first.
export function createPageView (registry) {
  return { name: 'SwitchboardPage', switchboardRegistry: registry, render: renderPage }
}

function renderPage (createElement) {
  const pagePath = this.$route.params.pagePath
  const page = this.$options.switchboardRegistry.state.pages.find(entry => entry.path === pagePath)
  if (!page) return createElement('div')
  return createElement(page.component, { key: page.path })
}
