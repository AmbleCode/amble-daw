import type { Operation } from "./ops";

/** Every message between the panel and the studio frame carries this channel name. */
export const BRIDGE_CHANNEL = "amble-daw";

export interface ToolRequest { channel: typeof BRIDGE_CHANNEL; kind: "tool"; id: number; name: string; arguments: unknown }
export interface ThemeMessage { channel: typeof BRIDGE_CHANNEL; kind: "theme"; variables: Record<string, string> }
export interface ReadyMessage { channel: typeof BRIDGE_CHANNEL; kind: "ready" }
export interface ResultMessage { channel: typeof BRIDGE_CHANNEL; kind: "result"; id: number; text: string; isError: boolean }
export type FrameMessage = ReadyMessage | ResultMessage;

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Accepts only well-formed messages from the studio; everything else is ignored. */
export function parseFrameMessage(data: unknown): FrameMessage | null {
  if (!record(data) || data.channel !== BRIDGE_CHANNEL) return null;
  if (data.kind === "ready") return { channel: BRIDGE_CHANNEL, kind: "ready" };
  if (data.kind === "result" && typeof data.id === "number" && typeof data.text === "string" && typeof data.isError === "boolean") {
    return { channel: BRIDGE_CHANNEL, kind: "result", id: data.id, text: data.text.slice(0, 500_000), isError: data.isError };
  }
  return null;
}

/** The studio tool (HostBridge.ts in patches/) an operation runs as. */
export function toolFor(operation: Operation): { name: string; arguments: Record<string, unknown> } {
  switch (operation.type) {
    case "set_bpm": return { name: "amble_set_bpm", arguments: { bpm: operation.bpm } };
    case "undo": return { name: "amble_undo", arguments: {} };
    case "redo": return { name: "amble_redo", arguments: {} };
    case "run_script": return { name: "run_script", arguments: { code: operation.code } };
  }
}

export const GET_PROJECT_TOOL = { name: "amble_get_project", arguments: {} } as const;
