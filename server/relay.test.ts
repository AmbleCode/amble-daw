import { describe, expect, it, vi } from "vitest";
import { DawRelay } from "./relay";
import { registerDawActions } from "./actions";
import { applyDawEdit, completeDawCommand, getDawProject, pollDawCommand } from "../shared/actions";

const scope = { projectId: "p", workspaceId: "w" };

describe("DawRelay", () => {
  it("fails fast when no panel has polled", async () => {
    await expect(new DawRelay().call(scope, "amble_get_project", {})).rejects.toThrow("DAW_PANEL_NOT_OPEN");
  });

  it("hands a command to the polling panel and returns its answer", async () => {
    const relay = new DawRelay();
    relay.claim(scope, "panel-aaaa");
    const call = relay.call(scope, "amble_set_bpm", { bpm: 100 });
    const command = relay.claim(scope, "panel-aaaa");
    expect(command).toMatchObject({ tool: "amble_set_bpm", arguments: { bpm: 100 } });
    expect(relay.claim(scope, "panel-aaaa")).toBeNull();
    expect(relay.complete(scope, "panel-aaaa", command!.id, { ok: true, text: "ok" })).toBe(true);
    await expect(call).resolves.toEqual({ ok: true, text: "ok" });
  });

  it("lets only the claiming panel complete a command", async () => {
    const relay = new DawRelay();
    relay.claim(scope, "panel-aaaa");
    const call = relay.call(scope, "amble_undo", {});
    const command = relay.claim(scope, "panel-aaaa")!;
    expect(relay.complete(scope, "panel-bbbb", command.id, { ok: true, text: "x" })).toBe(false);
    expect(relay.complete(scope, "panel-aaaa", command.id, { ok: true, text: "ok" })).toBe(true);
    await call;
  });

  it("keeps workspaces apart", async () => {
    const relay = new DawRelay();
    relay.claim(scope, "panel-aaaa");
    await expect(relay.call({ projectId: "p", workspaceId: "other" }, "amble_undo", {})).rejects.toThrow("DAW_PANEL_NOT_OPEN");
  });

  it("treats a panel that stopped polling as closed", async () => {
    let now = 1_000;
    const relay = new DawRelay({ now: () => now, panelTtlMs: 5_000 });
    relay.claim(scope, "panel-aaaa");
    now += 5_001;
    await expect(relay.call(scope, "amble_undo", {})).rejects.toThrow("DAW_PANEL_NOT_OPEN");
  });

  it("times out an unanswered command", async () => {
    vi.useFakeTimers();
    try {
      const relay = new DawRelay({ commandTimeoutMs: 100 });
      relay.claim(scope, "panel-aaaa");
      const call = relay.call(scope, "amble_undo", {});
      const assertion = expect(call).rejects.toThrow("DAW_COMMAND_TIMEOUT");
      await vi.advanceTimersByTimeAsync(101);
      await assertion;
    } finally { vi.useRealTimers(); }
  });
});

describe("registerDawActions", () => {
  function setup() {
    const handlers = new Map<string, (input: any) => unknown>();
    const relay = new DawRelay();
    registerDawActions({ handle: ((contract: { name: string }, handler: (input: any) => unknown) => { handlers.set(contract.name, handler); }) as any }, relay);
    const run = (name: string, input: unknown) => handlers.get(name)!(input);
    return { relay, run };
  }

  it("relays get_daw_project through the panel and validates the summary", async () => {
    const { run } = setup();
    await run(pollDawCommand.name, { ...scope, panelId: "panel-aaaa" });
    const pending = run(getDawProject.name, scope) as Promise<unknown>;
    const { command } = (await run(pollDawCommand.name, { ...scope, panelId: "panel-aaaa" })) as { command: { id: string; tool: string } };
    expect(command.tool).toBe("amble_get_project");
    await run(completeDawCommand.name, { ...scope, panelId: "panel-aaaa", id: command.id, ok: true, text: JSON.stringify({ open: true, name: "Song", bpm: 120, audioUnits: [] }) });
    await expect(pending).resolves.toEqual({ project: { open: true, name: "Song", bpm: 120, audioUnits: [] } });
  });

  it("maps apply_daw_edit operations to studio tools", async () => {
    const { run } = setup();
    await run(pollDawCommand.name, { ...scope, panelId: "panel-aaaa" });
    const pending = run(applyDawEdit.name, { ...scope, operation: { type: "set_bpm", bpm: 90 } }) as Promise<unknown>;
    const { command } = (await run(pollDawCommand.name, { ...scope, panelId: "panel-aaaa" })) as { command: { id: string; tool: string; arguments: unknown } };
    expect(command).toMatchObject({ tool: "amble_set_bpm", arguments: { bpm: 90 } });
    await run(completeDawCommand.name, { ...scope, panelId: "panel-aaaa", id: command.id, ok: true, text: "ok" });
    await expect(pending).resolves.toEqual({ ok: true, text: "ok" });
  });

  it("rejects operations the schema does not know", () => {
    expect(applyDawEdit.input.safeParse({ ...scope, operation: { type: "format_disk" } }).success).toBe(false);
    expect(applyDawEdit.input.safeParse({ ...scope, operation: { type: "set_bpm", bpm: 5 } }).success).toBe(false);
  });
});
