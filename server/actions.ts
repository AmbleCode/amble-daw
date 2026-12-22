import type { PluginServerContext } from "@amble/plugin/server";
import { applyDawEdit, completeDawCommand, getDawProject, pollDawCommand } from "../shared/actions";
import { GET_PROJECT_TOOL, toolFor } from "../shared/bridge";
import { projectSummarySchema } from "../shared/ops";
import type { DawRelay } from "./relay";

export function registerDawActions(server: Pick<PluginServerContext, "handle">, relay: DawRelay): void {
  server.handle(getDawProject, async (scope) => {
    const result = await relay.call(scope, GET_PROJECT_TOOL.name, GET_PROJECT_TOOL.arguments);
    if (!result.ok) throw new Error(`DAW_TOOL_FAILED: ${result.text.slice(0, 300)}`);
    return { project: projectSummarySchema.parse(JSON.parse(result.text)) };
  });
  server.handle(applyDawEdit, async ({ operation, ...scope }) => {
    const tool = toolFor(operation);
    const result = await relay.call(scope, tool.name, tool.arguments);
    return { ok: result.ok, text: result.text.slice(0, 20_000) };
  });
  server.handle(pollDawCommand, ({ panelId, ...scope }) => ({ command: relay.claim(scope, panelId) }));
  server.handle(completeDawCommand, ({ panelId, id, ok, text, ...scope }) => ({ accepted: relay.complete(scope, panelId, id, { ok, text }) }));
}
