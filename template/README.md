# Template: a first UI plugin

`hello-ui/` is a whole Bespok3d plugin that adds one UI plugin to Fluidd and Mainsail. Copy it to
start your own. `hello-page/` is the same plugin, but its UI plugin adds a page to the left menu
instead of a tile: copy it when you want a page. How UI plugins work is in [../doc/ui-plugins.md](../doc/ui-plugins.md), and every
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
| `channel`                         | `experiment`                    | Keep it while you work: with a 0.x version it never auto-updates. `experiment` can be published to Live. Choose Staging only when the plugin needs something Live does not support yet |
| `publisher`                       | `PLACEHOLDER`                   | Leave it: a signed build fills it in                             |
| `license` (not in the template)   | none                            | Optional: the full address of your license text                  |
| `min_daemon_version`              | `0.16.0`                        | Keep it: the first daemon that checks UI plugin files            |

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
[../doc/ui-plugins.md](../doc/ui-plugins.md).

The whole plugin is built and installed like any Bespok3d plugin, with the `b3-builder` command
(`npm install -g @bespok3d/builder`):

- [local-testing.md](https://github.com/Bespok3d/b3-builder/blob/dev/doc/local-testing.md): build
  the `.b3` and drag it onto the Bespok3d app window to install it on a printer.
- [plugin-zero-to-hero.md](https://github.com/Bespok3d/b3-builder/blob/dev/doc/plugin-zero-to-hero.md):
  a plugin from start to end.
- [anatomy-of-the-manifest.md](https://github.com/Bespok3d/b3-builder/blob/dev/doc/anatomy-of-the-manifest.md):
  every manifest field.
- [publishing-a-plugin.md](https://github.com/Bespok3d/b3-builder/blob/dev/doc/publishing-a-plugin.md):
  how others get it.

There is no capability to put in `requires` for UI plugins. The printer's adapter must know where
`ui-module` files go: the Snapmaker U1 adapter does, and on a printer whose adapter does not, the
install fails. `klipper-generic` is the only capability the template needs: it asks for no heater
or other part.

`core/tests/template.test.mjs` and `core/tests/template-page.test.mjs` run these templates in both
UIs on every gate, so they stay correct as Switchboard changes.
