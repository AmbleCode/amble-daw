import { describe, expect, it, vi } from "vitest";
import { createHostBridge } from "./host-bridge";
import { dawThemeVariables } from "./theme";
import { parseFrameMessage, toolFor } from "../shared/bridge";

const frame = () => ({ postMessage: vi.fn() });

describe("host bridge", () => {
  it("ignores messages from other windows or origins", () => {
    const win = frame();
    const bridge = createHostBridge({ window: win, origin: "paseo://addon-amble-daw" });
    const ready = { channel: "amble-daw", kind: "ready" };
    expect(bridge.handle({ source: {}, origin: "paseo://addon-amble-daw", data: ready })).toBe(false);
    expect(bridge.handle({ source: win, origin: "https://evil.example", data: ready })).toBe(false);
    expect(bridge.ready).toBe(false);
  });

  it("sends the theme once ready and resolves tool calls by id", async () => {
    const win = frame();
    const bridge = createHostBridge({ window: win, origin: "o" });
    bridge.setTheme({ "--color-background": "#111" });
    expect(win.postMessage).not.toHaveBeenCalled();
    bridge.handle({ source: win, origin: "o", data: { channel: "amble-daw", kind: "ready" } });
    expect(win.postMessage).toHaveBeenCalledWith({ channel: "amble-daw", kind: "theme", variables: { "--color-background": "#111" } }, "o");
    const call = bridge.call("amble_set_bpm", { bpm: 100 });
    const sent = win.postMessage.mock.calls.at(-1)![0];
    expect(sent).toMatchObject({ kind: "tool", name: "amble_set_bpm" });
    bridge.handle({ source: win, origin: "o", data: { channel: "amble-daw", kind: "result", id: sent.id, text: "ok", isError: false } });
    await expect(call).resolves.toEqual({ ok: true, text: "ok" });
  });

  it("rejects calls before the studio is ready", async () => {
    await expect(createHostBridge({ window: frame(), origin: "o" }).call("x", {})).rejects.toThrow("DAW_STUDIO_NOT_READY");
  });

  it("parses only well-formed frame messages", () => {
    expect(parseFrameMessage({ channel: "other", kind: "ready" })).toBeNull();
    expect(parseFrameMessage({ channel: "amble-daw", kind: "result", id: "1" })).toBeNull();
    expect(toolFor({ type: "run_script", code: "1" })).toEqual({ name: "run_script", arguments: { code: "1" } });
  });
});

describe("theme mapping", () => {
  it("maps host colours onto openDAW colour variables", () => {
    const colors = { surface0: "#101010", surface1: "#181818", surface2: "#202020", border: "#333", foreground: "#eee", foregroundMuted: "#999", accent: "#6af", accentForeground: "#000", statusSuccess: "#0f0", statusWarning: "#fa0", statusDanger: "#f00" };
    const vars = dawThemeVariables({ colors });
    expect(vars["--color-background"]).toBe("#101010");
    expect(vars["--color-blue"]).toBe("#6af");
    expect(Object.keys(vars).every((name) => /^--color-[a-z-]+$/.test(name))).toBe(true);
  });
});
