import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import { operationSchema, projectSummarySchema } from "./ops";

export const scopeSchema = z.strictObject({
  projectId: z.string().min(1).max(200),
  workspaceId: z.string().min(1).max(200),
});

const resultSchema = z.strictObject({ ok: z.boolean(), text: z.string() });

export const getDawProject = defineRpc({
  name: "get_daw_project",
  input: scopeSchema,
  output: z.strictObject({ project: projectSummarySchema }),
  agent: {
    title: "Inspect the DAW project",
    description: "Read the project open in the Amble DAW panel: name, tempo, audio units (instruments and buses) and whether undo or redo is available. The panel must be open in this workspace; otherwise this fails with DAW_PANEL_NOT_OPEN.",
  },
});

export const applyDawEdit = defineRpc({
  name: "apply_daw_edit",
  input: scopeSchema.extend({ operation: operationSchema }).strict(),
  output: resultSchema,
  agent: {
    title: "Edit the DAW project",
    description: "Apply one edit to the project open in the Amble DAW panel. Operations: set_bpm{bpm 30-1000}; undo; redo; run_script{code}: JavaScript for the openDAW scripting API (openDAW.getProject(), project.addInstrumentUnit(key,props), unit.noteTracks[0].addRegion({position,duration}), region.addEvent({position,duration,pitch}), project.bpm = 120, then project.openInStudio()). One call is one undo step shared with the panel. Fails with DAW_PANEL_NOT_OPEN when the panel is closed.",
    inputSchema: scopeSchema.extend({ operation: z.looseObject({ type: z.string() }) }).strict(),
  },
});

// Panel-only calls: the open panel claims queued commands and reports their results.
export const pollDawCommand = defineRpc({
  name: "daw_poll_command",
  input: scopeSchema.extend({ panelId: z.string().min(8).max(80) }).strict(),
  output: z.strictObject({ command: z.strictObject({ id: z.string(), tool: z.string(), arguments: z.unknown() }).nullable() }),
});

export const completeDawCommand = defineRpc({
  name: "daw_complete_command",
  input: scopeSchema.extend({ panelId: z.string().min(8).max(80), id: z.string(), ok: z.boolean(), text: z.string().max(500_000) }).strict(),
  output: z.strictObject({ accepted: z.boolean() }),
});
