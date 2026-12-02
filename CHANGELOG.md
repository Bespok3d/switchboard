# Changelog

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

- Snap-ins are now called ui-plugins. The section in Fluidd's and Mainsail's settings is now
  called UI plugins.
- A ui-plugin now exports `onMount(api)` instead of `setup(api)`, and an optional `onUnmount()`
  instead of the `stop` function `setup` returned. `onUnmount` runs once for every `onMount`, also
  when `onMount` failed or was still running when the ui-plugin left the page.

## 0.1.0-pre.3

- Switching to another printer inside Fluidd or Mainsail now shows that printer's own snap-ins,
  tiles and settings. Before, the first printer's snap-ins stayed on the page and could still send
  G-code, now to the new printer.
- A snap-in's `setup` may return a `stop` function, called when the snap-in leaves the page.
- Snap-ins now load through the UI's own Moonraker connection, with its address and login, from
  the printer's `config/bespok3d/moonraker/ui-modules/` folder. Any printer the UI can talk to
  loads its snap-ins, behind a proxy or on any port, with no web server setup.
- A snap-in runs from its text, so it can import only full URLs, never a file next to it.
- A snap-in reaches the printer's Moonraker through `api.moonrakerUrl` and `api.moonrakerFetch`,
  with the UI's own login, so it also works on a printer with Moonraker logins on.

## 0.1.0-pre.2

- A snap-in can change Mainsail's Extruder panel, under the shared tile name `extruder`. In Fluidd
  the extruder controls sit in the Toolhead card, so `extruder` changes that card there.

## 0.1.0-pre.1

- Fluidd and Mainsail now always get the full printer settings when a second browser opens them.
  Snapmaker's Moonraker used to answer a later browser from another browser's saved reply, which
  left out the settings: Fluidd's Tune page came up empty, and Mainsail lost its Extruder panel or
  stayed on its loading screen.

## 0.1.0-pre

- First version. Fluidd 1.38.1 and Mainsail 2.19.0 load snap-ins from the `/ui-modules/` folder
  of the UI's own web server.
- A snap-in can add a dashboard tile or change one of the UI's own tiles, the same way in both UIs.
- A Switchboard section in settings turns snap-ins on and off, picks one per capability and edits
  their settings, saved on the printer.
- A snap-in that breaks is switched off and the others keep running.
