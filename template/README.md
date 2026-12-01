# Template: a first UI plugin

`hello-ui/` is a whole Bespok3d plugin that adds one UI plugin to Fluidd and Mainsail. Copy it to
start your own. How UI plugins work is in [../doc/ui-plugins.md](../doc/ui-plugins.md), and every
`api` call is in [../doc/api.md](../doc/api.md).

| File                                   | What it is                                               |
| -------------------------------------- | -------------------------------------------------------- |
| `manifest.json`                        | The plugin: it places the UI plugin file on the printer  |
| `files/ui-modules/hello-ui.mjs`        | The UI plugin itself                                     |
| `doc/README.md`, `doc/CHANGELOG.md`    | What the user reads in the app                           |

## Make it yours

Pick an id: lower-case words joined by dashes, like `my-tile`. Then put it in these places:

| Where                                   | What to change                                       |
| --------------------------------------- | ---------------------------------------------------- |
| The file name                           | `files/ui-modules/hello-ui.mjs` to `my-tile.mjs`     |
| `id` in that file                       | `'hello-ui'` to `'my-tile'`                          |
| `manifest.json` `name`                  | `"hello-ui"` to `"my-tile"`                          |
| `manifest.json` `install.place`         | `src` and `name` to the new file name                |

The file name must be the plugin's `name` followed by `.mjs`: the daemon refuses any other name.
The tile's `name` in `addTile` does not have to match the id, but must be unused by the other UI
plugins. Then change `title`, the settings, the tile, and `doc/`.

The manifest holds placeholders. Put yours in:

| Field                             | Placeholder                     | Put                                                              |
| --------------------------------- | ------------------------------- | ---------------------------------------------------------------- |
| `title`, `description`, `tagline` | Hello text                      | What your plugin does                                            |
| `author`                          | `Your name`                     | Your name                                                        |
| `source`, `homepage`              | `https://example.com/your-repo` | Your repo's address                                              |
| `published_at`, `updated_at`      | A date                          | The day you release it                                           |
| `channel`                         | `experiment`                    | Keep it while you work: with a 0.x version it never auto-updates |
| `publisher`                       | `PLACEHOLDER`                   | Leave it: a signed build fills it in                             |

Keep these lines of `manifest.json` as they are:

- `"permissions": ["ui-module"]`: the daemon places a UI plugin file only with this permission.
- `"require": [{ "service": "switchboard", "cardinality": "many" }]`: the Fluidd and Mainsail
  plugins provide `switchboard`, which loads UI plugins. Without one of them installed, nothing runs
  the file.

## What the template shows

- `onMount` adds a tile with `api.addTile` and builds it with `api.vue`.
- It asks the printer for `server/info` with `api.moonrakerFetch`, so it uses the UI's own login.
- It keeps asking on a timer, and returns a stop function that clears the timer and ends the request
  still open.
- A failed request shows on the tile; it does not stop the UI plugin.
- A setting, `greeting`, read with `api.settings.get` and shown with `api.notify`.

## Build and install it

A UI plugin file alone can be tried on a printer first: see Try it on a printer in
[../doc/ui-plugins.md](../doc/ui-plugins.md). The whole plugin is built and installed like any
Bespok3d plugin, with the Bespok3d app's `scripts/pack-plugins.sh`: see
[plugin-from-zero-to-hero.md](../../Bespok3d_history/doc/plugin-from-zero-to-hero.md), steps 3 and
4, and [package-format.md](../../Bespok3d_history/doc/package-format.md) for every manifest field.
UI plugins run only on printers whose adapter supports them; today that is the Snapmaker U1.

`core/tests/template.test.mjs` runs this template in both UIs on every gate, so it stays correct
as Switchboard changes.
