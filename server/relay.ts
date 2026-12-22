import { randomUUID } from "node:crypto";

export interface RelayScope { projectId: string; workspaceId: string }
export interface RelayCommand { id: string; tool: string; arguments: unknown }
export interface RelayResult { ok: boolean; text: string }

interface Pending {
  command: RelayCommand;
  claimedBy: string | null;
  resolve(result: RelayResult): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

export interface RelayOptions {
  /** How long a panel counts as open after its last poll. */
  panelTtlMs?: number;
  /** How long an agent call waits for the panel's answer. */
  commandTimeoutMs?: number;
  now?: () => number;
}

const key = (s: RelayScope) => `${s.projectId}\u0000${s.workspaceId}`;

/**
 * Carries agent calls to the open panel and its answers back. The panel polls for work (the same
 * claim pattern the video editor uses for export jobs); a call fails fast when no panel polled
 * recently, so an agent never waits on a closed editor.
 */
export class DawRelay {
  private readonly queues = new Map<string, Pending[]>();
  private readonly lastSeen = new Map<string, number>();
  private readonly ttl: number;
  private readonly timeout: number;
  private readonly now: () => number;

  constructor(options: RelayOptions = {}) {
    this.ttl = options.panelTtlMs ?? 6_000;
    this.timeout = options.commandTimeoutMs ?? 60_000;
    this.now = options.now ?? Date.now;
  }

  panelOpen(scope: RelayScope): boolean {
    const seen = this.lastSeen.get(key(scope));
    return seen !== undefined && this.now() - seen <= this.ttl;
  }

  /** Queue one tool call for the panel and wait for its result. */
  call(scope: RelayScope, tool: string, args: unknown): Promise<RelayResult> {
    if (!this.panelOpen(scope)) return Promise.reject(new Error("DAW_PANEL_NOT_OPEN: open the Amble DAW panel in this workspace"));
    const k = key(scope);
    return new Promise<RelayResult>((resolve, reject) => {
      const command: RelayCommand = { id: randomUUID(), tool, arguments: args };
      const pending: Pending = {
        command, claimedBy: null, resolve, reject,
        timer: setTimeout(() => { this.remove(k, command.id); reject(new Error("DAW_COMMAND_TIMEOUT: the panel did not answer")); }, this.timeout),
      };
      const queue = this.queues.get(k) ?? [];
      queue.push(pending);
      this.queues.set(k, queue);
    });
  }

  /** A panel's poll: marks it present and hands out the oldest unclaimed command, if any. */
  claim(scope: RelayScope, panelId: string): RelayCommand | null {
    const k = key(scope);
    this.lastSeen.set(k, this.now());
    const next = this.queues.get(k)?.find((p) => p.claimedBy === null);
    if (!next) return null;
    next.claimedBy = panelId;
    return next.command;
  }

  /** Only the panel that claimed a command may complete it. */
  complete(scope: RelayScope, panelId: string, id: string, result: RelayResult): boolean {
    const k = key(scope);
    const pending = this.queues.get(k)?.find((p) => p.command.id === id);
    if (!pending || pending.claimedBy !== panelId) return false;
    this.remove(k, id);
    pending.resolve(result);
    return true;
  }

  dispose(): void {
    for (const [k, queue] of this.queues) for (const p of queue) { clearTimeout(p.timer); p.reject(new Error("DAW_RELAY_STOPPED")); this.queues.delete(k); }
  }

  private remove(k: string, id: string): void {
    const queue = this.queues.get(k);
    if (!queue) return;
    const i = queue.findIndex((p) => p.command.id === id);
    if (i >= 0) { clearTimeout(queue[i].timer); queue.splice(i, 1); }
    if (queue.length === 0) this.queues.delete(k);
  }
}
