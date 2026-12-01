# Writing a UI plugin

A UI plugin adds to, or changes, the dashboard of Fluidd and Mainsail. Switchboard, built into both
UIs, loads it and gives it one `api` that works the same in both. Every `api` call is in
[api.md](api.md). A whole plugin to copy is in [../template/](../template/README.md).

## The file

A UI plugin is one `.mjs` file. A Bespok3d plugin places it on the printer with the `ui-module`
class, under the name `<plugin name>.mjs`; the template shows how.

```js
export default {
  id: 'hello-ui',
  title: 'Hello',
  capabilities: [],
  uis: ['fluidd', 'mainsail'],
  minSwitchboardVersion: '0.1.0-pre.7',
  settings: [
    { key: 'greeting', label: 'Greeting', type: 'string', default: 'Hello from the printer' },
  ],
  onMount(api) {
    api.addTile({ name: 'hello-ui', title: 'Hello', component: HelloCard });
    const pollTimer = setInterval(refresh, 5000, api);
    return function stopPolling() {
      clearInterval(pollTimer);
    };
  },
};
```

| Field                   | Required | What it is                                                                     |
| ----------------------- | -------- | ------------------------------------------------------------------------------ |
| `id`                    | yes      | Lower-case words joined by dashes. Unique among the printer's UI plugins       |
| `title`                 | no       | The name shown in settings and before each notice. The `id` when left out      |
| `capabilities`          | yes      | A list of lower-case words joined by dashes. May be `[]`. See Capabilities     |
| `uis`                   | yes      | `'fluidd'`, `'mainsail'` or both. Another UI lists it only if it breaks a rule |
| `minSwitchboardVersion` | yes      | The oldest Switchboard it runs on, like `'0.1.0'`. See Versions                |
| `settings`              | no       | The settings the user can change. See Settings                                 |
| `onMount(api)`          | yes      | Runs when the UI plugin joins the page. See Life cycle                         |
| `onUnmount()`           | no       | Runs when it leaves the page. See Life cycle                                   |

`onMount` and `onUnmount` are called with `this` set to the exported object. The stop function is
not: pass it what it needs with `bind`, as the template does.

## How it is loaded

Switchboard lists the folder `config/bespok3d/moonraker/ui-modules/` on the printer, through the
UI's own Moonraker connection. It skips hidden files and every file that does not end in `.mjs`,
and takes the rest in file name order. It downloads each one with the UI's login, so it works
behind a proxy, on any port and with Moonraker logins on.

The file then runs from its text, not from an address. So:

- It can import only full URLs, like `https://...`. Never a file next to it.
- `import.meta.url` is not the file's address.
- It reaches the printer with `api.moonrakerUrl` and `api.moonrakerFetch`, never with a guessed address.
- Every mount runs the file again. State at the top of the file starts fresh, and code at the top
  of the file runs again: keep side effects, like defining a custom element, in `onMount`.
- A module it imports runs only once per page. It must keep no state of its own.

## Life cycle

`onMount(api)` runs when the UI plugin joins the page. It may be async. It may return a function:
the stop function.

When the UI plugin leaves the page, Switchboard runs the stop function first, then `onUnmount`.
Together they must clear everything the UI plugin started: timers, listeners, open requests.

- It leaves the page when the user switches to another printer, or when the UI plugin fails.
- `onUnmount` runs once for every `onMount` that was called, also when `onMount` threw.
- When `onMount` is still running, the stop function and `onUnmount` run as soon as it ends.
- Both may be async. When one throws or rejects, Switchboard logs it in the browser console.
- By then the UI plugin is off the page, so its `api` calls are refused. See After a stop in
  [api.md](api.md).

UI plugins mount one at a time, in file name order. Switchboard waits at most 10 seconds for each
`onMount`, each stop function and each `onUnmount`. One still running after that keeps running, but
Switchboard goes on without it. After a switch to
another printer, the new printer's UI plugins mount once the leaving ones are done.

## When it fails

A UI plugin fails when its `onMount` throws or rejects, for example when an `addTile` in it throws,
or when one of its patches throws or returns no component. Then:

- the user sees a notice: `<title> stopped: <the error>`;
- its tiles are removed, and a patched tile goes back to the UI's own;
- it leaves the page as above;
- the other UI plugins keep running.

An error the UI plugin catches itself does not stop it. The template catches a failed request and
shows it on its tile.

## Settings

Each entry of `settings` is `{ key, label, type, default }`:

- `key` starts with a letter and holds only letters, digits, `_` and `-`. Each key is used once.
- `label` is the text the user sees.
- `type` is `'boolean'`, `'string'` or `'number'`, and `default` has that type.

The user edits them under Settings > UI plugins, in a row titled `<title>: <label>`. Read them with
`api.settings.get(key)` and save them with `api.settings.set(key, value)`. They are saved in the
printer's Moonraker database, so they follow the printer, not the browser.

## Capabilities

A capability names something only one UI plugin should do at a time, like `camera`. When two UI
plugins that are on offer the same capability, Settings > UI plugins shows a row "UI plugin for
<capability>" where the user picks one. The other one does not run, and its row says "Off: another
UI plugin provides <capability>".

- The user's pick wins while that UI plugin is installed and on.
- Otherwise the first one in file name order wins.
- A UI plugin that wins some of its capabilities but not all of them does not run.

A UI plugin that only adds its own tile needs no capability: use `capabilities: []`.

## Versions

`minSwitchboardVersion` is a version like `'0.1.0'` or `'0.1.0-pre.7'`, compared the semver way. A
UI whose Switchboard is older lists the UI plugin as "Not loaded: It needs Switchboard X or newer.
This UI has Switchboard Y." and does not run it. Set it to the Switchboard version that first had
everything your UI plugin uses.

## What the user sees in settings

Settings > UI plugins lists every UI plugin with a switch to turn it on or off, and its state. While
the list loads it says "Loading the UI plugins". When the folder cannot be read it says "Switchboard
could not load the UI plugins", with the error. With no file it says "No UI plugins installed.".

| State                     | Means                                                        |
| ------------------------- | ------------------------------------------------------------ |
| Starting                  | It is mounting                                               |
| On                        | It runs                                                      |
| Off                       | The user turned it off                                       |
| Off: another UI plugin... | Another UI plugin won its capability                         |
| Failed: ...               | It failed, with the error                                    |
| Not loaded: ...           | The file breaks a rule, with the reason. Listed by file name |

The reasons for "Not loaded":

- `Its id must be lower-case words joined by dashes.`
- `Its capabilities must be a list of lower-case words joined by dashes.`
- `Its uis must be a list of UI names.`
- `Its minSwitchboardVersion must be a version like '0.1.0'.`
- `It needs Switchboard X or newer. This UI has Switchboard Y.`
- `It has no onMount function.`
- `Its onUnmount must be a function.`
- `Its title must be text.`
- `Its settings must be a list of { key, label, type, default } with unique keys.`
- `It has no default export.`
- `It could not be loaded: <the error>`: the download or the import failed, for example a syntax
  error.
- `The UI plugin in <file> already uses the id <id>.`: two files share an id. The first one in file
  name order runs.

Turning a UI plugin on or off, and picking one for a capability, apply after a page reload. A
setting value applies at once: `api.settings.get` returns the new value.
