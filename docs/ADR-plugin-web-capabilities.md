# Plugins declare web interface capabilities; the person approves them

- Status: Proposed (2026-12-23). Requested by the owner; the owner approved the exception to the named-source rule for this host change.
- Source: no outside project. This generalises the add-on allow-list added for Amble DAW (AmbleCode/Amble#699).

## Context

Amble DAW needs a cross-origin isolated web view, `eval`, MIDI and its own storage. #699 added them by naming
`amble-daw` in the desktop. Every future plugin of this kind would need a core change and an app release.

## Decision

A plugin declares `webApp: { isolated, scriptEval, midi }` in `amble-plugin.json`. The desktop serves the installed
`editor-web/` (hash-verified) on `paseo://addon-<id>/` in a web view with its own partition, and applies each
capability only after the person approves exactly that list in a native dialog. The approval is stored in
`<home>/addon-web-grants.json`; asking for more later asks again; a decline lasts until restart. The sandbox (no Node,
no popups, no network, WebRTC off, other permissions refused) is the same for every plugin and not configurable.

## Consequences

- New plugins of this kind ship and update without a core change. The built-in video editor frame is unchanged.
- The trusted-plugin model is unchanged: plugin server code is still unsandboxed. The dialog is about the web page only.
- `unsafe-eval` stays an explicit line in the dialog.
- Not covered: consent UI inside the app (a native dialog is used), per-plugin revocation (delete its entry in the grants file).
