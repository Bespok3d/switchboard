# Changelog

## 0.1.0-pre.12

- Fluidd: uploading several files one after another now works in Safari. Every upload after the
  first sent the first file again until the page was reloaded. Uploading a folder works there too.
  This is the fix merged upstream in fluidd-core/fluidd#2155.

## 0.1.0-pre.11

- Switchboard's code now lives in the Bespok3d org on GitHub, and its npm page links there.

## 0.1.0-pre.10

- Switchboard is now on npm, as `@bespok3d/switchboard`. It was on the gitea registry before.
- Fluidd and Mainsail now show their version tagged `-bespok3d`, like `v1.38.1-bespok3d`, so a
  Switchboard build is told apart from vanilla. Mainsail showed `v0.0.0` before.
- The build now runs Fluidd's and Mainsail's own tests and checks, and stops if one fails.
- A ui-plugin now gets the UI it runs in, in `api.ui`, and the UI's own store and socket, in
  `api.store` and `api.socket`.
- A ui-plugin can now draw with the Vuetify parts and the UI's own parts by name, like
  `h('v-btn')`, in Fluidd too.
- A ui-plugin can now have an `onError`. It runs with the error when the ui-plugin fails, before
  its `onUnmount`.
- A ui-plugin can now be a folder: its `index.mjs` runs and imports the `.mjs` files next to it
  with `./<file name>.mjs`. A host may pass `moduleUrls`.
- A ui-plugin now gets Spoolman as the UI knows it, in `api.spoolman`, and the UI's own spool
  dialog for an AFC lane, in `api.laneSpoolDialog`, and for a tool, in `api.toolSpoolDialog`.
- A ui-plugin can now add a page with `api.addPage`. The left menu lists it under the UI's own
  pages, and it is drawn at `/ui-plugins/<path>`. `template/hello-page/` shows how.
- Fluidd and Mainsail now hide their AFC panel when Klipper's AFC object sets `hide_afc_panel`.
  Spools and Tools sets it, so its lanes are not shown twice. A real AFC does not, so nothing
  changes for it.
- On a Snapmaker printer, the AFC print screen of Fluidd and Mainsail now lists the print's tools
  to map. It listed none, because Snapmaker's Moonraker gives the weight per tool another name.
- A host must now pass `store`, a `socket` function and a Vue with `component` and `directive`.
  `globalParts` and `componentsByFileName` are new.

## 0.1.0-pre.9

- Fluidd: the settings menu now lists UI plugins, and clicking it jumps to that section.

## 0.1.0-pre.8

- A tile can now put its own buttons in the title bar of its frame, with `titleActions` in
  `addTile`.

## 0.1.0-pre.7

- After a switch to another printer, its ui-plugins mount only once the leaving ones have finished
  mounting and unmounting. Each `onMount`, stop function or `onUnmount` that hangs holds them up
  for 10 seconds at most, and only once.
- A ui-plugin whose `onMount` hangs no longer keeps the other ui-plugins off the page: after
  10 seconds the next ones mount.
- A stop function returned from `onMount` now runs when the ui-plugin leaves the page, before
  `onUnmount`.
- Mainsail: the UI plugins tab title can now be translated like the other settings tabs.
- The package now ships its license, GPL-3.0.

## 0.1.0-pre.6

- A ui-plugin now names the oldest Switchboard it runs on, in `minSwitchboardVersion`. A UI whose
  Switchboard is older lists the ui-plugin under UI plugins with the reason, and does not run it.

## 0.1.0-pre.5

- Switchboard is now a package that Fluidd and Mainsail install: the patch series imports the
  loader from `@bespok3d/switchboard` instead of copying it into the UI's source, and the build
  adds the package packed from this checkout.
- The package now holds only the loader and its api. To build a UI, run `scripts/build.sh` from a
  Switchboard checkout.

## 0.1.0-pre.4

- The section in Fluidd's and Mainsail's settings is now called UI plugins.
- A ui-plugin now exports `onMount(api)` instead of `setup(api)`, and an optional `onUnmount()`
  instead of the `stop` function `setup` returned. `onUnmount` runs once for every `onMount`, also
  when `onMount` failed or was still running when the ui-plugin left the page.

## 0.1.0-pre.3

- Switching to another printer inside Fluidd or Mainsail now shows that printer's own ui-plugins,
  tiles and settings. Before, the first printer's ui-plugins stayed on the page and could still send
  G-code, now to the new printer.
- A ui-plugin's `setup` may return a `stop` function, called when the ui-plugin leaves the page.
- UI plugins now load through the UI's own Moonraker connection, with its address and login, from
  the printer's `config/bespok3d/moonraker/ui-modules/` folder. Any printer the UI can talk to
  loads its ui-plugins, behind a proxy or on any port, with no web server setup.
- A ui-plugin runs from its text, so it can import only full URLs, never a file next to it.
- A ui-plugin reaches the printer's Moonraker through `api.moonrakerUrl` and `api.moonrakerFetch`,
  with the UI's own login, so it also works on a printer with Moonraker logins on.

## 0.1.0-pre.2

- A ui-plugin can change Mainsail's Extruder panel, under the shared tile name `extruder`. In Fluidd
  the extruder controls sit in the Toolhead card, so `extruder` changes that card there.

## 0.1.0-pre.1

- Fluidd and Mainsail now always get the full printer settings when a second browser opens them.
  Snapmaker's Moonraker used to answer a later browser from another browser's saved reply, which
  left out the settings: Fluidd's Tune page came up empty, and Mainsail lost its Extruder panel or
  stayed on its loading screen.

## 0.1.0-pre

- First version. Fluidd 1.38.1 and Mainsail 2.19.0 load ui-plugins from the `/ui-modules/` folder
  of the UI's own web server.
- A ui-plugin can add a dashboard tile or change one of the UI's own tiles, the same way in both UIs.
- A Switchboard section in settings turns ui-plugins on and off, picks one per capability and edits
  their settings, saved on the printer.
- A ui-plugin that breaks is switched off and the others keep running.
