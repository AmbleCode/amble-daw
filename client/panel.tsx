import { useRpc, useWorkspace, type PluginWorkspacePanelProps } from "@amble/plugin/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { completeDawCommand, pollDawCommand } from "../shared/actions";
import { createHostBridge, type FrameWindow, type HostBridge } from "./host-bridge";
import { dawThemeVariables } from "./theme";

/**
 * The studio is a static web app the desktop serves on its own origin (addon-web), shown here in a
 * frame. Spike status: the origin name and the frame element are unverified in a running Amble; see
 * docs/FEASIBILITY.md "What could not be tested".
 */
export const STUDIO_ORIGIN = "paseo://addon-amble-daw";
export const STUDIO_URL = `${STUDIO_ORIGIN}/index.html`;
const POLL_MS = 1_000;

interface DomFrame { src: string; title: string; style: Record<string, string>; contentWindow: FrameWindow | null; setAttribute(name: string, value: string): void; remove(): void }
interface BrowserWindow {
  document: { createElement(tag: "iframe"): DomFrame };
  addEventListener(type: "message", listener: (event: { source: unknown; origin: string; data: unknown }) => void): void;
  removeEventListener(type: "message", listener: (event: { source: unknown; origin: string; data: unknown }) => void): void;
}
const browserWindow = (): BrowserWindow | null => {
  const w = (globalThis as { window?: Partial<BrowserWindow> }).window;
  return w?.document && w.addEventListener ? (w as BrowserWindow) : null;
};

type Props = Omit<PluginWorkspacePanelProps, "params" | "revision" | "tab">;

export function DawPanel(props: Props) {
  const workspace = useWorkspace(props.workspaceId, (item) => ({ projectId: item.projectId, archivingAt: item.archivingAt }));
  if (!workspace || workspace.archivingAt) {
    return <View style={{ flex: 1, padding: 16, backgroundColor: props.theme.colors.surface0 }}><Text style={{ color: props.theme.colors.foregroundMuted }}>Select a workspace to use Amble DAW.</Text></View>;
  }
  return <Studio key={`${props.host.id}:${props.workspaceId}`} {...props} projectId={workspace.projectId} />;
}

function Studio({ theme, workspaceId, projectId }: Props & { projectId: string }) {
  const hostRef = useRef<{ appendChild(child: unknown): void } | null>(null);
  const bridgeRef = useRef<HostBridge | null>(null);
  const poll = useRpc(pollDawCommand);
  const complete = useRpc(completeDawCommand);
  const panelId = useMemo(() => `panel-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`, []);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const variables = useMemo(() => dawThemeVariables(theme), [theme]);

  useEffect(() => {
    const browser = browserWindow();
    const host = hostRef.current;
    if (!browser || !host) { setStatus("unavailable"); return; }
    const frame = browser.document.createElement("iframe");
    // Spike: the studio needs crossOriginIsolated, which the host must provide (see FEASIBILITY.md).
    frame.setAttribute("allow", "cross-origin-isolated; autoplay; midi; microphone");
    frame.title = "Amble DAW";
    frame.style.position = "absolute"; frame.style.inset = "0"; frame.style.width = "100%"; frame.style.height = "100%"; frame.style.border = "0";
    frame.src = STUDIO_URL;
    host.appendChild(frame);
    const bridge = createHostBridge({ get window() { return frame.contentWindow; }, origin: STUDIO_ORIGIN }, () => setStatus("ready"));
    bridgeRef.current = bridge;
    const onMessage = (event: { source: unknown; origin: string; data: unknown }) => { bridge.handle(event); };
    browser.addEventListener("message", onMessage);
    return () => { browser.removeEventListener("message", onMessage); bridge.dispose(); bridgeRef.current = null; frame.remove(); };
  }, []);

  useEffect(() => { bridgeRef.current?.setTheme(variables); }, [variables, status]);

  useEffect(() => {
    if (status !== "ready") return;
    const scope = { projectId, workspaceId };
    let stopped = false;
    let busy = false;
    const tick = async () => {
      if (busy || stopped) return;
      busy = true;
      try {
        const { command } = await poll({ ...scope, panelId });
        if (command && bridgeRef.current) {
          const outcome = await bridgeRef.current.call(command.tool, command.arguments).catch((e: unknown) => ({ ok: false, text: e instanceof Error ? e.message : "DAW_ERROR" }));
          await complete({ ...scope, panelId, id: command.id, ok: outcome.ok, text: outcome.text });
        }
      } catch { /* the next tick retries */ } finally { busy = false; }
    };
    const timer = setInterval(() => void tick(), POLL_MS);
    void tick();
    return () => { stopped = true; clearInterval(timer); };
  }, [status, poll, complete, panelId, projectId, workspaceId]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
      <View ref={(node) => { hostRef.current = node as unknown as { appendChild(child: unknown): void } | null; }} style={{ flex: 1, position: "relative" }} />
      {status !== "ready" ? (
        <View pointerEvents="none" style={{ position: "absolute", left: 12, bottom: 8 }}>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{status === "unavailable" ? "DAW_UNAVAILABLE: needs the desktop app." : "Starting the studio"}</Text>
        </View>
      ) : null}
    </View>
  );
}
