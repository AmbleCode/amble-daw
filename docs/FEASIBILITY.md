# Amble DAW feasibility spike

Date: 2026-12-22. Machine: Windows 11, node 24.19, cargo 1.100.1, headless Chrome (Playwright) for browser tests.
Scope: can the real openDAW studio run in an Amble workspace panel, edited by Amble agents?

## Verdict

**Viable, but not by the plugin alone.** Everything on the openDAW side works and was measured. The blocker is the
Amble desktop host: it must serve the studio cross-origin isolated, and today it cannot.

| Question | Result |
| --- | --- |
| Builds on Windows | Yes, static bundle, about 1h of wall time the first time (see 1) |
| Runs under Amble's add-on CSP | Yes, measured in headless Chrome with the exact `addonWebContentPolicy` |
| Works offline | Yes, boots with every external host blocked (see 1.4) |
| Plugin can host it alone | No. Needs a core change (see 2.3) |
| Agent bridge | Works, measured end to end (see 3) |
| Theming | Works, measured (see 4) |
| Licence | Compatible with AGPL-3.0-or-later; a list of items to exclude (see 5) |

Not tested, because it needs a GUI Amble desktop: the real panel, the `paseo://` origin, audio output, Electron's
behaviour (see 6).

## 1. Build

Source: `github.com/andremichelle/openDAW` at `e22c23758260927037de75aa9d836f645a46b2a7` (HEAD on 2026-12-22;
`@opendaw/app-studio` is still version 0.6.9; the tag `@opendaw/app-studio@0.6.9` is `cedefc2`). Cloned into a scratch
directory outside this repository.

### 1.1 Commands that worked

```sh
git clone --depth 1 https://github.com/andremichelle/openDAW.git opendaw-src      # 23 s
cd opendaw-src
npm ci --ignore-scripts --no-audit --no-fund                                       # 4 min 48 s, 1229 packages
rustup target add wasm32-unknown-unknown                                           # stable, for crates/matchering
rustup toolchain install nightly --profile minimal -c rust-src                     # matchering's PIC device needs -Zbuild-std
npx turbo run build --filter=@opendaw/studio-scripting --filter=@opendaw/studio-matchering   # about 4 min + 2 min 15 s
# prebuilt engine and stock plugins from npm instead of building them (see 1.2)
npm pack @opendaw/studio-core-wasm@0.3.11 @opendaw/stock-plugins@0.0.9
#   extract each package/dist into packages/studio/core-wasm/dist and packages/studio/stock-plugins/dist
git apply <this repo>/patches/0001-host-bridge.patch
cd packages/app/studio && npx tsc --noEmit && npx vite build                      # tsc clean; vite 2 min 36 s cold, 1 min 13 s warm
```

### 1.2 Is the Rust wasm engine build required?

No for the engine and stock plugins, yes for one small piece.

- `@opendaw/studio-core-wasm` (engine, devices) is published on npm with its `dist/wasm/*.wasm` (0.3.11, AGPL). The
  studio's `vite.config.ts` copies `core-wasm/dist/wasm` into the bundle as `wasm-engine/` and only warns when it is
  absent. Using the npm `dist` avoids a nightly `-Zbuild-std` build of every device.
- `@opendaw/stock-plugins` `dist/plugins` is also on npm. Building it here fails (`wasm-opt not found`, binaryen
  not installed), and the studio's `vite build` hard-fails without `plugins/catalogue.json`. The npm `dist` was used.
- `@opendaw/studio-matchering` (mastering device, GPL-3.0-or-later, `private`, not on npm) must be built. It needed the
  `wasm32-unknown-unknown` target and nightly `rust-src`. It built without `wasm-opt`.
- Turbo pitfall: when a task such as `stock-plugins#build` fails, turbo wipes its `dist`. Restore the npm copy
  before running `vite build`.
- Windows: no problems building. The compression plugin logs odd `dist/C:/...` paths but writes a normal `dist/`.

An Amble release build should pin the three npm packages and add `wasm-opt` rather than copy this recipe.

### 1.3 Output

Static bundle, `packages/app/studio/dist`, no server code.

- 379 files (without `.br` and `.map`), 59 MB; 29.5 MB of that is `assets/ort-wasm-simd-threaded.jsep-*.wasm`
  (ONNX Runtime for the neural features, useless offline). Without it about 29 MB. Source maps add 69 MB, brotli copies
  6 MB; ship neither.
- `index.html` plus one `<script type="module" src="/main.<uuid>.js">`. No inline script, no inline handlers. Absolute
  asset paths (`/main...`), fine on an origin of its own.
- 83 JS chunks, workers (`ScriptWorker`, `wasm-offline-worker`, monaco `ts.worker`), AudioWorklets (`processors`,
  `wasm-processor`), `wasm-engine/wasm/engine.wasm` (1 MB) and stretch, `matchering.wasm`, `device_mastering.wasm`,
  `nam.wasm`, `plugins/*/device_*.wasm` (4.3 MB), fonts, images, `tubular/` presets.

### 1.4 Network at runtime

No Firebase, no Dropbox SDK calls unless the user signs in. Hosts found in `packages/**/src` and seen at runtime:

| Host | For | Needed? |
| --- | --- | --- |
| `assets.opendaw.studio` | samples, soundfonts, WCLAP plugins, community presets, ONNX models (basic-pitch, htdemucs, tempo-cnn), ffmpeg via `package.opendaw.studio` | Optional content. Without it there is no sample or soundfont library. |
| `api.opendaw.studio` | sample/soundfont index, `users/count.php` visitor counter, `rooms/*`, `music/*` publishing, contests, SoundCloud token | Telemetry and publishing, none needed |
| `opendaw.community`, `community.opendaw.studio` | community scripts and presets | Optional |
| `logs.opendaw.studio` | error reports (`ErrorHandler.ts`) | Telemetry, must stay blocked |
| `live.opendaw.studio` (wss, stun/turn) | live rooms, agent relay, P2P assets | Optional |
| `fonts.googleapis.com` | VU meter font | Cosmetic |
| `raw.githubusercontent.com`, `api.github.com`, `api.npmjs.org` | script links, stats page | Optional |
| `www.googleapis.com`, `api.dropboxapi.com`, `api.soundcloud.com`, `www.dropbox.com` | cloud backup | Optional, off by default |
| `www.tone3000.com` | NAM amp models | Optional |

Measured: the studio served with `connect-src 'self' data: blob:` boots and renders fully (864 DOM nodes, transport,
timeline). Every one of those hosts is refused by the CSP; the app logs "Community presets unavailable" and carries
on. No request left the machine (`external origins requested: []`). Its OAuth client ids (Dropbox, Google, SoundCloud)
and the TURN credential are hard-coded in `boot.ts` and `AssetPeerConnection.ts`; strip them in a release patch.

## 2. Hosting inside Amble

### 2.1 What the plugin API offers

- `HtmlFrame` (`@amble/plugin/client`): one HTML string, opaque origin, no storage, `worker-src 'none'` unless the
  plugin declares network domains, document size cap 32 MB. A 59 MB multi-file app with workers, worklets and
  IndexedDB/OPFS cannot run there.
- Design's pattern (`client/frames.ts`, `preview/use-dom-frame.ts`): the panel creates a DOM `iframe`, `sandbox="allow-scripts"`,
  `srcdoc` of one document, with a nonce-authenticated `postMessage` bridge. Same one-document limit.
- `isolated-frame` (desktop `plugin-inventory/isolated-frame`): `paseo://app/isolated-frame/<id>` shown in an Electron
  `<webview>` with its own in-memory session, sandboxed to an opaque origin, WebRTC off. Closed policy. One document.
- **`addon-web`** (desktop `plugin-inventory/addon-web/index.ts`): the right primitive. Serves an installed add-on's
  `editor-web/` folder on its own origin `paseo://addon-<name>/`, only files listed in `editor-web/manifest.json` with
  matching bytes and SHA-256. CSP: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' data: blob:;
  worker-src 'self' blob:; frame-src blob:; frame-ancestors <app>`. No network, no remote code. The renderer's `frame-src`
  already lists these origins (`addonWebFrameSources`). It was built for the video editor's OpenReel UI.

### 2.2 Why it is not enough today

1. **Hard-coded allow list.** `SERVED` in `addon-web/index.ts` is `{ "video-editor": "addon-video-editor" }`. Any other
   `paseo://addon-*` host answers 404. A plugin cannot add itself.
2. **Cross-origin isolation (measured blocker).** The studio calls `alert("crossOriginIsolated must be enabled")` and stops
   when `window.crossOriginIsolated` is false (`main.ts`); it needs `SharedArrayBuffer` for the audio ring buffers.
   `addon-web` sets no COOP/COEP headers and the Amble app page sets none. Headless Chrome results:

   | Setup | `crossOriginIsolated` | Studio |
   | --- | --- | --- |
   | Top-level page, COOP `same-origin` + COEP `require-corp` | true | boots, full UI |
   | iframe of that page inside a parent with the same headers | true | boots, full UI |
   | iframe inside a parent **without** COOP/COEP (what Amble's app page is) | false | dialog, blank UI |
3. **`unsafe-eval` for scripts.** openDAW's scripting runs agent and user scripts with `new AsyncFunction(...)` in a worker
   (`ScriptRunner.ts`). Under the add-on CSP this fails: `EvalError ... 'unsafe-eval' is not an allowed source`
   (measured). With `'unsafe-eval'` added to `script-src` the same call works (measured).
4. **Storage persistence.** Projects live in the origin's OPFS/IndexedDB. Whether `paseo://addon-*` keeps them across
   restarts was not tested (no Electron run, see 6).

### 2.3 Recommended hosting, and what core must change

Recommended: **a `<webview>` guest that loads `paseo://addon-amble-daw/index.html`**, the same mechanism as the isolated
frame. A webview is its own top-level browsing context, so COOP/COEP on its documents make it isolated without touching
the app page (making the whole app `require-corp` would break its `https:` images and fonts; `credentialless` is an
option that needs its own testing). Core changes, none made here:

1. `addon-web`: add `"amble-daw": "addon-amble-daw"` to `SERVED`, ideally read per add-on from `amble-plugin.json`.
2. `addon-web`: per-add-on headers `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`,
   `Cross-Origin-Resource-Policy: same-origin`.
3. `addon-web`: per-add-on `'unsafe-eval'` in `script-src` (needed for `run_script`; the alternative is the typed tools only,
   see 3.3) with the owner's approval, since it widens the policy for this add-on.
4. Main process: allow `will-attach-webview` for `paseo://addon-amble-daw/` with a persistent partition (projects
   survive), the same hardening as the isolated frame (no node, no popups, permissions refused except audio output and
   MIDI), and a preload relay for `postMessage` (the isolated frame already has `ISOLATED_FRAME_MESSAGE_CHANNEL`).
5. Plugin client: a `WebviewFrame` or a generic "addon web view" component, so plugins do not create the element themselves.

The panel in this repo uses a plain `iframe` plus `allow="cross-origin-isolated"` as a placeholder; it type-checks and its
message logic is unit tested, but it will not boot the studio in Amble until items 1 and 2 plus either the webview or an
isolated app page exist.

Fallback if the owner will not allow core changes: open the studio in an external browser tab served by the plugin's server
process (its own HTTP origin with the headers). The bridge then needs a WebSocket instead of `postMessage`, and the panel
only shows a launcher. That loses the in-panel UI, so it is not the goal.

## 3. Agent bridge

### 3.1 What openDAW already has

- Box graph (`lib-box`): every edit is `project.editing.modify(() => ...)`, one transaction = one undo step; `editing.undo()`
  and `redo()`. `AGENTS.md` makes this a hard rule for contributions.
- `studio-scripting`: a typed facade (`openDAW.getProject()`, `project.addInstrumentUnit("Vaporisateur", ...)`,
  `unit.noteTracks[0].addRegion(...)`, `region.addEvent({position, duration, pitch})`, `project.bpm = 120`,
  `project.openInStudio()`) over a copy of the box graph. `openInStudio()` sends update tasks back; the host checks the
  graph checksum and applies them in one `editing.modify`, so a script is one undo step.
- `src/script/AgentConnection.ts`: openDAW's own agent protocol over a WebSocket (`ws://127.0.0.1:8790` local relay or
  `wss://live.opendaw.studio`): tools `get_api`, `run_script`, `get_context`, `begin_task`, `end_task`. The WebSocket is
  blocked by the add-on CSP and is not wanted (third-party relay).

### 3.2 The bridge, built and measured

`patches/0001-host-bridge.patch` (129 lines, applies cleanly to the pinned commit, `tsc` clean) adds `HostBridge.ts`: when the
studio is framed it listens for `postMessage` from `window.parent`, runs a tool, and replies. Tools: the existing
`get_api`, `run_script`, `get_context` (via a one-line public `AgentConnection.callTool`) and new typed tools that need no
`eval`: `amble_get_project`, `amble_set_bpm`, `amble_undo`, `amble_redo`. It announces `{kind:"ready"}` on boot.

Measured in headless Chrome against the patched build, parent page driving the iframe:

```
amble_get_project -> {"open":false}
run_script (newProject 'Spike', bpm 100, openInStudio)  -> "made"        (needs unsafe-eval)
amble_get_project -> {"open":true,"name":"Spike","bpm":100,"audioUnits":[{...,"type":"output","label":"Output"}],"canUndo":false,"canRedo":false}
amble_set_bpm 90  -> ok;  get_project -> bpm 90, canUndo true
amble_undo        -> ok;  get_project -> bpm 100, canUndo false, canRedo true
```

Without `unsafe-eval`, `run_script` returns the CSP `EvalError` and the typed tools keep working.

### 3.3 Amble side (built, unit tested, not run in Amble)

Mirrors `amble-music-editor` and the video editor's claim pattern.

```
agent -> apply_daw_edit (RPC, `agent` metadata) -> server DawRelay.call()
panel polls daw_poll_command every 1 s  (DawRelay.claim; presence = last poll within 6 s)
panel -> postMessage tool request -> studio frame -> reply
panel -> daw_complete_command (only the claiming panel may complete)  -> agent call resolves
```

- `get_daw_project {projectId, workspaceId}` returns the summary above; `apply_daw_edit` takes `set_bpm`, `undo`, `redo`,
  `run_script`. Both fail fast with `DAW_PANEL_NOT_OPEN` when no panel polled in 6 s, and with `DAW_COMMAND_TIMEOUT`
  after 60 s. Unknown operations are rejected by the schema.
- Undo is the studio's own, so panel and agent edits already share one history. There is no revision number: the
  checksum guard inside scripts reports "project changed while the script ran".
- Subscriptions (`defineSubscription`) could replace polling; polling was chosen to match the sibling add-ons.
- Richer typed tools (add_instrument, add_note_region with notes) are better than `run_script` long term: no `eval`, schemas
  the agent can see. They are small additions to `HostBridge.ts`, using the same adapters as `StudioScriptHost`.
  The spike has the transport and four tools, not the full vocabulary.
- Persistence: the project lives in the studio's browser storage; the server holds nothing. Agent edits need the panel open.

## 4. Theming

openDAW paints from CSS custom properties: `initializeColors` in `studio-enums/src/Colors.ts` writes `--color-bright`,
`gray`, `dark`, `shadow`, `black`, `background`, `panel-background(-bright|-dark)`, `header-background`,
`footer-background`, and the accents `blue`, `green`, `yellow`, `cream`, `orange`, `red`, `purple`, `menu-active` inline on
`:root`; 209 source files use `var(--color-*)`. It also has built-in schemes `classic`, `modern`, `contrast`.

`HostBridge` receives `{kind:"theme", variables}` and writes a `<style>` with `:root{--color-x: v !important}`, which beats
the inline values. Measured: after sending three variables the body background became `rgb(40, 0, 60)`.
`client/theme.ts` maps the 11 `PluginTheme` colours onto the 16 variables (`surface0/1/2` to background and panels,
`foreground` to bright/gray, `foregroundMuted` to dark/shadow, `border` to black, `accent` to blue and menu-active,
status colours to green, orange, red). Limits: canvas drawing code that reads the TypeScript `Colors` objects (timeline
regions, meters, some waveform colours) keeps openDAW's palette, and the studio's neutrals are tuned around one hue, so
a very light host theme needs the mapping tuned by eye. Not judged visually: no screenshot of the themed studio in Amble.

## 5. Licence audit

Walked the production dependency tree of `@opendaw/app-studio` (145 packages) from `package.json` files:

| Licence | Packages | AGPL-3.0-or-later compatible |
| --- | --- | --- |
| AGPL-3.0-or-later | 21 (all `@opendaw/*` engine, core, lib) | same licence |
| MIT, ISC, BSD-2/3, Apache-2.0, Python-2.0 | 114 | yes |
| LGPL-3.0-or-later | 5 (`plugin-ui`, `plugin-frame`, `studio-icons`, `studio-markdown`, `studio-scrollbars`) | yes |
| GPL-3.0-or-later | 1 (`studio-matchering`, Matchering port) | yes (GPLv3 section 13 pairs with AGPLv3) |
| MPL-2.0 | `mediabunny`; `dompurify` is MPL-2.0 or Apache-2.0 | yes, file-level copyleft; keep notices |
| MIT AND Zlib; MIT OR GPL-3.0-or-later | `pako`; one more | yes |

No proprietary or non-commercial package in the tree. Items outside `package.json` to handle:

- **Exclude:** ONNX Runtime wasm (29.5 MB, MIT, but useless offline) and every ONNX model. `tempo-cnn` is **AGPL** with a
  note asking for confirmation; `htdemucs` is MIT, `htdemucs-jx` and `basic-pitch` Apache-2.0. Models are not in the bundle
  (fetched from `assets.opendaw.studio`, blocked by CSP).
- **Exclude:** sponsor and partner artwork in `public/images` (`loopmasters.webp`, `modeaudio.webp`, `tone3000.svg`,
  `classroom.webp`, `studio-meta.jpg`, `become_a_patron_button.png`), `manifesto.md`, `sitemap.xml`, `robots.txt`. Third-party marks
  with no licence file; Amble branding replaces the logo.
- **Ship licence text:** Rubik 300/400 woff2 (SIL OFL 1.1, no licence file in the repo), signalsmith-stretch (MIT,
  `licenses/`), Dexed cartridges in `public/tubular` (GPL-3.0 per `tubular/index.json`; the "Tubular Classics" one is CC0).
- **Remote content not shipped, licences unaudited:** samples, soundfonts and WCLAP plugins on `assets.opendaw.studio`. If
  Amble ever mirrors them, each needs its own review; today the offline studio has none, so there is no sample library.
- **Strip** hard-coded OAuth client ids and the TURN credential (see 1.4).
- AGPL consequence: the add-on is AGPL as a whole, and users who interact with it over a network are owed its source;
  `NOTICE.md` and `CHANGES.md` cover openDAW attribution and the patch. Amble core stays Apache-2.0 and only talks to the
  add-on through the plugin interface.

## 6. What could not be tested

- Electron: a probe (`electron.exe` 44.11.6 with a custom `probe://` scheme, iframe and `<webview>`) hung in this
  environment (network service crashed at start), so there is no Electron measurement of `crossOriginIsolated`, the
  webview route, or storage persistence. The Chrome results above are for Chrome 159 headless, not Amble.
- The panel itself (`client/panel.tsx`) has never rendered; only its pure parts (host bridge, theme, relay) have tests.
- Audio output and recording; headless Chrome starts the audio engine, but no sound was heard or captured.
- Visual quality of the theme mapping, mobile (the studio refuses phones: it shows a desktop-only page).
- The `editor-web/manifest.json` writer follows `addon-web/index.ts` (`files[name] = {bytes, sha256}`) and is unit tested
  for that shape, but no real Amble loaded it.

## 7. Next steps if approved

1. Owner decision on the core changes in 2.3 (webview, headers, `unsafe-eval`), and an ADR for the add-on (`NOTICE.md` mentions
   `docs/ADR-amble-daw.md`; it does not exist yet).
2. Core PR (in `AmbleCode/Amble`): per-add-on `addon-web` entries and headers, webview host and relay, tests.
3. Build script for `editor-web/` (pinned npm engine and plugins, `wasm-opt`, exclusions from section 5, `npm run manifest`).
4. Typed tool vocabulary in `HostBridge.ts` and matching `apply_daw_edit` operations; run in a real Amble desktop and check
   storage, audio and the theme visually.
