import { useRpc, useWorkspace, type PluginWorkspacePanelProps } from "@amble/plugin/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { completeDawCommand, pollDawCommand } from "../shared/actions";
import { createHostBridge, type FrameWindow, type HostBridge } from "./host-bridge";
import { dawThemeVariables } from "./theme";

/**
 * The studio is a static web app the desktop serves on its own origin (addon-web), shown here in an
 * Electron web view of its own so the page is cross-origin isolated. Not yet run in a live Amble
 * desktop: see docs/FEASIBILITY.md "What could not be tested".
 */
export const STUDIO_ORIGIN = "paseo://addon-amble-daw";
export const STUDIO_URL = `${STUDIO_ORIGIN}/index.html`;
const POLL_MS = 1_000;

export const STUDIO_PARTITION = "persist:amble-addon-amble-daw";
/** The channel the desktop's guest preload relays on; repeated from the desktop add-on web view. */
export const RELAY_CHANNEL = "lyre:addon-web:message";

interface WebviewElement {
  src: string;
  partition: string;
  title: string;
  style: Record<string, string>;
  setAttribute(name: string, value: string): void;
  send(channel: string, text: string): void;
  addEventListener(type: "ipc-message", listener: (event: { channel: string; args: unknown[] }) => void): void;
  remove(): void;
}
interface BrowserDocument { createElement(tag: "webview"): WebviewElement }
const browserDocument = (): BrowserDocument | null => {
  const w = (globalThis as { window?: { document?: BrowserDocument; paseoDesktop?: unknown } }).window;
  // Only the desktop app can show the studio: it serves the page and isolates it.
  return w?.document && w.paseoDesktop ? w.document : null;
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
    const doc = browserDocument();
    const host = hostRef.current;
    if (!doc || !host) { setStatus("unavailable"); return; }
    const view = doc.createElement("webview");
    view.title = "Amble DAW";
    // The desktop only attaches a web view with exactly this address and partition, and gives it a
    // sandbox with no Node, no network and its own storage that survives restarts.
    view.setAttribute("partition", STUDIO_PARTITION);
    view.partition = STUDIO_PARTITION;
    view.style.position = "absolute"; view.style.inset = "0"; view.style.width = "100%"; view.style.height = "100%"; view.style.border = "0";
    view.src = STUDIO_URL;
    // The bridge sees the web view as a window: what it posts goes to the page through the relay.
    const target: FrameWindow = { postMessage: (message) => { try { view.send(RELAY_CHANNEL, JSON.stringify(message)); } catch { /* not attached yet */ } } };
    const bridge = createHostBridge({ window: target, origin: STUDIO_ORIGIN }, () => setStatus("ready"));
    bridgeRef.current = bridge;
    view.addEventListener("ipc-message", (event) => {
      if (event.channel !== RELAY_CHANNEL || typeof event.args[0] !== "string") return;
      let data: unknown;
      try { data = JSON.parse(event.args[0]); } catch { return; }
      bridge.handle({ source: target, origin: STUDIO_ORIGIN, data });
    });
    host.appendChild(view);
    return () => { bridge.dispose(); bridgeRef.current = null; view.remove(); };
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
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{status === "unavailable" ? "DAW_UNAVAILABLE: Amble DAW needs the Amble desktop app." : "Starting the studio"}</Text>
        </View>
      ) : null}
    </View>
  );
}
