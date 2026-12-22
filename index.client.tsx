import type { PluginClientContext } from "@amble/plugin/client";
import { DawPanel } from "./client/panel";

export default function contribute(client: PluginClientContext) {
  client.addWorkspacePanel({ id: "amble-daw", title: "Amble DAW", icon: "Music", context: "workspace", locations: ["workspace", "explorer"], Component: DawPanel });
  client.addCommandCenterItem({ id: "open-amble-daw", title: "Open Amble DAW", keywords: ["daw", "openDAW", "music", "studio", "mixer"], icon: "Music", context: "workspace", onSelect({ openPanel }) { openPanel("amble-daw"); } });
  return () => {};
}
