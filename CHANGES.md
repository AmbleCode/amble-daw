# Changes to openDAW

Amble DAW does not fork openDAW. It builds the upstream studio at commit
`00a9bf1ebab35f650b9eb35b760068e61795d80d` (`@opendaw/app-studio` 0.6.10) with the patches in `patches/`.

| Patch | Files | What and why |
| --- | --- | --- |
| `0001-host-bridge.patch` | `packages/app/studio/src/script/HostBridge.ts` (new), `script/AgentConnection.ts`, `boot.ts` | Lets the embedding Amble panel call the studio's own agent tools (`run_script`, `get_context`) and four typed tools (`amble_get_project`, `amble_set_bpm`, `amble_undo`, `amble_redo`) by `postMessage`, and apply `--color-*` theme variables. Does nothing when the studio is not framed. Replaces the WebSocket relay that the studio otherwise uses for agents. |

Apply with `git apply patches/0001-host-bridge.patch` inside an openDAW checkout at the commit above.
