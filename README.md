# Amble DAW

An optional Amble add-on that runs openDAW (AGPL-3.0-or-later) in the workspace panel, with Amble agents
editing the same project through native Amble tools. It adds no AI chat of its own.

Status: in development. The desktop host side (isolated web view, cross-origin isolation headers, eval for scripts) is
proposed in a pull request to `AmbleCode/Amble`. The studio bundle (`editor-web/`) is built from the pinned openDAW commit
with `patches/0001-host-bridge.patch` at release time and is not stored in this repository. Not yet run in a live Amble
desktop. Agents use `get_daw_project` and `apply_daw_edit` (`set_bpm`, `undo`, `redo`, `run_script`). Read
`docs/FEASIBILITY.md` first.
