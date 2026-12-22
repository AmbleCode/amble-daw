import { z } from "zod";

/** Largest script an agent may send; the studio runs it in its script worker. */
export const MAX_SCRIPT_CHARS = 60_000;

/**
 * Edits an agent may ask for. Each one maps to one tool of the patched studio (see shared/bridge.ts),
 * and one tool call is one undo step in the studio's own history.
 */
export const operationSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("set_bpm"), bpm: z.number().min(30).max(1000) }),
  z.strictObject({ type: z.literal("undo") }),
  z.strictObject({ type: z.literal("redo") }),
  // openDAW scripting API (openDAW.getProject(), project.addInstrumentUnit, addNoteTrack, addRegion, addEvent ...).
  z.strictObject({ type: z.literal("run_script"), code: z.string().min(1).max(MAX_SCRIPT_CHARS) }),
]);
export type Operation = z.infer<typeof operationSchema>;

export const projectSummarySchema = z.looseObject({
  open: z.boolean(),
  name: z.string().optional(),
  bpm: z.number().optional(),
  audioUnits: z.array(z.looseObject({ uuid: z.string(), type: z.string(), label: z.string() })).optional(),
  canUndo: z.boolean().optional(),
  canRedo: z.boolean().optional(),
});
export type ProjectSummary = z.infer<typeof projectSummarySchema>;
