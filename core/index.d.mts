// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Types for the UI patches, which are TypeScript in both Fluidd and Mainsail. Components are
// `unknown` here: each UI hands in its own and core never looks inside them.

export interface VueLike {
  observable<T extends object> (state: T): T
  /** Vue.component: with only a name it returns the registered component, if any. */
  component (name: string, definition?: unknown): unknown
  /** Vue.directive: with only a name it returns the registered directive, if any. */
  directive (name: string, definition?: unknown): unknown
}

export interface UiAdapter {
  readonly uiName: 'fluidd' | 'mainsail'
  tileComponentName (tileName: string): string
  frameTile (tile: { frame: unknown, componentName: string, title: string, content: unknown, titleActions?: unknown }): object
  settingsSection (createElement: unknown, parts: SwitchboardHost['parts'], rows: unknown[]): unknown
  readonly fieldProps: Readonly<Record<string, unknown>>
  readonly switchClass: string
  readonly dividerClass: string
  readonly spoolman: UiSpoolman
}

/** What the UI keeps of Spoolman, and its own spool dialogs for an AFC lane and for a tool. */
export interface UiSpoolman {
  installed (store: unknown): boolean
  address (store: unknown): string | undefined
  spools (store: unknown): unknown[]
  readonly refreshAction: string
  laneSpoolDialog (lanePort: LanePort): object
  toolSpoolDialog (lanePort: LanePort): object
}

/** How a lane's or a tool's spool dialog reaches the UI and the printer for its ui-plugin. */
export interface LanePort {
  readonly store: unknown
  printer (): Record<string, unknown>
  gcode (script: string): Promise<unknown>
  notify (message: string): void
}

export interface TileRegistry {
  readonly adapter: UiAdapter
}

/** A page a ui-plugin added with `api.addPage`, as the UI's menu and page view read it. */
export interface SwitchboardPageEntry {
  readonly uiPluginId: string
  readonly name: string
  readonly path: string
  readonly title: string
  /** The icon's SVG path, on a 24 by 24 grid like the @mdi/js icons. */
  readonly icon: string
  readonly component: unknown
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
  /** The UI's own Vuex store, handed to ui-plugins as it is. */
  store: unknown
  /**
   * The UI's own Moonraker socket (Vue.$socket), handed to each ui-plugin as it is when it mounts. A
   * function, because the UIs set up their socket after the switchboard file is loaded.
   */
  socket: () => unknown
  /** Parts registered by name before any ui-plugin mounts. A name the UI already has keeps its own. */
  globalParts?: {
    components?: Record<string, unknown>
    directives?: Record<string, unknown>
  }
  connection: {
    getItem (namespace: string): Promise<{ value?: unknown } | undefined>
    postItem (namespace: string, key: string, value: unknown): Promise<unknown>
    gcodeScript (script: string): Promise<unknown>
    /** Moonraker's server.files.get_directory for a path under its roots. */
    listFolder (path: string): Promise<{ dirs: { dirname: string }[], files: { filename: string }[] }>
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
  /**
   * The addresses the files of a folder ui-plugin are imported from. Blob URLs when left out. A
   * host that passes its own `importSource` passes addresses that importer can import.
   */
  moduleUrls?: { create (sourceText: string): string, release (moduleUrl: string): void }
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
/** Keys a glob of component files by file name, and drops a name two files share. */
export function componentsByFileName<Component> (componentsByPath: Record<string, Component>): Record<string, Component>
export function uncachedObjects<Objects extends Record<string, string[] | null>> (objects: Objects): Objects & Record<string, string[] | null>
export function uncachedListParams (): Record<string, null>
/** Adds `filament_weights` from Snapmaker's `filament_weight` when the file metadata has only the latter. */
export function withFilamentWeights<FileMetadata extends object> (fileMetadata: FileMetadata): FileMetadata & { filament_weights?: number[] }
/** False when the printer has no AFC object, or its AFC object sets `hide_afc_panel`. */
export function showsAfcPanel (afcStatus: unknown): boolean
/** The name of the one route every ui-plugin page is drawn at. */
export const PAGE_ROUTE_NAME: 'switchboard-page'
/** The path of that route: the page's own path fills `:pagePath`. */
export const PAGE_ROUTE_PATH: '/ui-plugins/:pagePath'
/** The view that route draws: the page whose path is in the address, or nothing while no ui-plugin added it. */
export function createPageView (registry: TileRegistry): object
/** The address a page's menu entry opens. */
export function pageAddress (page: SwitchboardPageEntry): string
/** The pages ui-plugins added, in the order they were added. Reactive: a menu that reads it follows it. */
export function registeredPages (registry: TileRegistry): readonly SwitchboardPageEntry[]
