import { BRIDGE_CHANNEL, parseFrameMessage, type ThemeMessage, type ToolRequest } from "../shared/bridge";

export interface FrameWindow { postMessage(message: unknown, targetOrigin: string): void }

/** What the host side of the bridge needs from the studio frame. */
export interface BridgeTarget {
  readonly window: FrameWindow | null;
  /** The origin the studio is served from; messages from any other origin are ignored. */
  readonly origin: string;
}

export interface HostBridge {
  /** Run one studio tool and resolve with its answer. */
  call(name: string, args: unknown, timeoutMs?: number): Promise<{ ok: boolean; text: string }>;
  setTheme(variables: Record<string, string>): void;
  /** Feed every `message` event of the panel's window here. Returns true when it was ours. */
  handle(event: { source: unknown; origin: string; data: unknown }): boolean;
  readonly ready: boolean;
  dispose(): void;
}

export function createHostBridge(target: BridgeTarget, onReady: () => void = () => {}): HostBridge {
  let nextId = 1;
  let ready = false;
  const waiting = new Map<number, { resolve(r: { ok: boolean; text: string }): void; reject(e: Error): void; timer: ReturnType<typeof setTimeout> }>();
  let theme: Record<string, string> | null = null;

  const send = (message: ToolRequest | ThemeMessage) => target.window?.postMessage(message, target.origin);

  return {
    get ready() { return ready; },
    call(name, args, timeoutMs = 55_000) {
      if (!ready) return Promise.reject(new Error("DAW_STUDIO_NOT_READY"));
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { waiting.delete(id); reject(new Error("DAW_STUDIO_TIMEOUT")); }, timeoutMs);
        waiting.set(id, { resolve, reject, timer });
        send({ channel: BRIDGE_CHANNEL, kind: "tool", id, name, arguments: args });
      });
    },
    setTheme(variables) {
      theme = variables;
      if (ready) send({ channel: BRIDGE_CHANNEL, kind: "theme", variables });
    },
    handle(event) {
      if (event.origin !== target.origin || !target.window || event.source !== target.window) return false;
      const message = parseFrameMessage(event.data);
      if (!message) return false;
      if (message.kind === "ready") {
        ready = true;
        if (theme) send({ channel: BRIDGE_CHANNEL, kind: "theme", variables: theme });
        onReady();
        return true;
      }
      const entry = waiting.get(message.id);
      if (entry) { clearTimeout(entry.timer); waiting.delete(message.id); entry.resolve({ ok: !message.isError, text: message.text }); }
      return true;
    },
    dispose() {
      for (const entry of waiting.values()) { clearTimeout(entry.timer); entry.reject(new Error("DAW_PANEL_CLOSED")); }
      waiting.clear();
      ready = false;
    },
  };
}
