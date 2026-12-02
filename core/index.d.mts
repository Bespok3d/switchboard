// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Types for the UI patches, which are TypeScript in both Fluidd and Mainsail. Components are
// `unknown` here: each UI hands in its own and core never looks inside them.

export interface VueLike {
  observable<T extends object> (state: T): T
}

export interface UiAdapter {
  readonly uiName: 'fluidd' | 'mainsail'
  tileComponentName (tileName: string): string
  frameTile (tile: { frame: unknown, componentName: string, title: string, content: unknown, titleActions?: unknown }): object
  settingsSection (createElement: unknown, parts: SwitchboardHost['parts'], rows: unknown[]): unknown
  readonly fieldProps: Readonly<Record<string, unknown>>
  readonly switchClass: string
  readonly dividerClass: string
}

export interface TileRegistry {
  readonly adapter: UiAdapter
}

export interface LayoutEntry {
  id: string
  enabled: boolean
  collapsed: boolean
}

export interface PanelEntry {
  name: string
  visible: boolean
}

export interface SwitchboardHost {
  vue: VueLike
  registry: TileRegistry
  connection: {
    getItem (namespace: string): Promise<{ value?: unknown } | undefined>
    postItem (namespace: string, key: string, value: unknown): Promise<unknown>
    gcodeScript (script: string): Promise<unknown>
    /** Moonraker's server.files.get_directory for a path under its roots. */
    listFolder (path: string): Promise<{ files: { filename: string }[] }>
    /** A one-use token for one HTTP request to Moonraker, or null when the UI is not logged in. */
    requestToken (): Promise<string | null>
  }
  notify (message: string, kind: 'info' | 'error'): void
  printerState (): unknown
  frames: { tile: unknown }
  parts: {
    row: unknown
    switch: unknown
    select: unknown
    textField: unknown
    divider: unknown
    subheader: unknown
    card: unknown
    cardText: unknown
  }
  fetch?: typeof fetch
  importSource?: (sourceText: string) => Promise<unknown>
}

export interface Switchboard {
  readonly state: { phase: 'idle' | 'loading' | 'ready' | 'failed' }
  /** `printerUrl` is the address the UI reaches Moonraker at, without a trailing slash. */
  start (printerUrl: string): Promise<void>
  /** Call on every printer change, before the new printer connects. */
  stop (): void
  readonly settingsPage: object
}

export const fluiddAdapter: UiAdapter
export const mainsailAdapter: UiAdapter

export function createTileRegistry (vue: VueLike, adapter: UiAdapter): TileRegistry
export function isUiPluginTileId (tileId: unknown): boolean
export function registeredTileIds (registry: TileRegistry): string[]
export function resolveTile (registry: TileRegistry, componentName: string, localComponents: object | undefined): string | object
export function sharedTileNames (): string[]
export function dashboardContainers (containers: LayoutEntry[][], tileIds: string[]): LayoutEntry[][]
export function containersToSave (shownContainers: LayoutEntry[][], placedContainers: LayoutEntry[][], tileIds: string[]): LayoutEntry[][]
export function possiblePanelNames (registry: TileRegistry): string[]
export function panelTitle (registry: TileRegistry, panelName: string): string | undefined
export function panelsToSave (registry: TileRegistry, shownPanels: PanelEntry[], storedPanels: PanelEntry[] | undefined): PanelEntry[]
export function createSwitchboard (host: SwitchboardHost): Switchboard
export function isMissingFolderError (error: unknown): boolean
export function uncachedObjects<Objects extends Record<string, string[] | null>> (objects: Objects): Objects & Record<string, string[] | null>
export function uncachedListParams (): Record<string, null>
