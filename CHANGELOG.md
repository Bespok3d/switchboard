# Changelog

## 0.1.0-pre.3

- Switching to another printer inside Fluidd or Mainsail now shows that printer's own snap-ins,
  tiles and settings. Before, the first printer's snap-ins stayed on the page and could still send
  G-code, now to the new printer.
- A snap-in's `setup` may return a `stop` function, called when the snap-in leaves the page.
- A printer's `/ui-modules/` folder needs a CORS header, so a page served by another printer can
  load its snap-ins after a switch.
- Snap-ins now load for a printer behind a proxy path. Before, the path was dropped and the
  snap-ins were looked for in the wrong place.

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
