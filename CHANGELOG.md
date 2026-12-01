# Changelog

## 0.1.0-pre

- First version. Fluidd 1.38.1 and Mainsail 2.19.0 load snap-ins from the `/ui-modules/` folder
  of the UI's own web server.
- A snap-in can add a dashboard tile or change one of the UI's own tiles, the same way in both UIs.
- A Switchboard section in settings turns snap-ins on and off, picks one per capability and edits
  their settings, saved on the printer.
- A snap-in that breaks is switched off and the others keep running.
