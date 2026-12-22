# Amble DAW: run openDAW as a separate AGPL add-on

- Status: Proposed (2026-12-22). Owner asked for openDAW as its own add-on, "Amble DAW", properly licensed.
- Scope: this repository only (AGPL-3.0-or-later). No AGPL code goes into Amble core or the Apache-2.0 add-ons.
- Number: take the next free number in private `docs/adr/` when filed.

## Decision
Run the real openDAW studio (AGPL-3.0-or-later) in a workspace panel, patched with a postMessage bridge so Amble
agents edit the same project. Complements Amble Music Control (Signal, MIT, MIDI sketching); this one is the full DAW.

## Licence
Whole repo is AGPL-3.0-or-later with openDAW's notices (`NOTICE.md`, `CHANGES.md`, `patches/`). Source stays public
and available to every user. Exclude the ONNX runtime and models, sponsor/partner images and hard-coded credentials
(see `docs/FEASIBILITY.md`).

## Blocked on Amble core (owner decisions)
Per-add-on allow-list entry in `addon-web`, COOP/COEP cross-origin isolation, `unsafe-eval` for openDAW's scripting,
a webview with a persistent partition and a message relay. See `docs/FEASIBILITY.md`.
