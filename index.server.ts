import type { PluginServerContext } from "@amble/plugin/server";
import { registerDawActions } from "./server/actions";
import { DawRelay } from "./server/relay";

export default function contribute(server: PluginServerContext) {
  const relay = new DawRelay();
  registerDawActions(server, relay);
  return () => relay.dispose();
}
