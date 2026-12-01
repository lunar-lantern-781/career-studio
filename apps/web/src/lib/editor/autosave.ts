import { ApiError, NetworkError } from "../api";

/**
 * Autosave state machine (spec p.4, ADR 0005). Framework-free so it can be tested with fake timers.
 *
 *   saved ──edit──▶ dirty ──800 ms idle / flush──▶ saving ──ok──▶ saved
 *                                                    │ network/5xx/429 ▶ offline (auto-retry with backoff)
 *                                                    │ 412             ▶ conflict (stops; user decides)
 *                                                    └ other 4xx       ▶ error (waits for the next edit)
 *
 * Invariants: one save in flight at a time; unsent edits are never dropped; the status is
 * "saved" only when the server has acknowledged the latest snapshot.
 */
export type SaveStatus = "saved" | "dirty" | "saving" | "offline" | "conflict" | "error";

export interface SaveState {
  status: SaveStatus;
  /** Message for "error"; server-provided. */
  message?: string;
}

export interface AutosaveOptions<TDoc, TResult> {
  save: (doc: TDoc, etag: string, signal: AbortSignal) => Promise<{ etag: string; result: TResult }>;
  onState: (state: SaveState) => void;
  onSaved: (result: TResult, doc: TDoc) => void;
  delayMs?: number;
  retryBaseMs?: number;
  retryMaxMs?: number;
}

export class Autosaver<TDoc, TResult> {
  private etag: string;
  private pending: TDoc | null = null;
  private inFlight = false;
  private flushRequested = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private failures = 0;
  private disposed = false;
  private controller: AbortController | null = null;
  private state: SaveState = { status: "saved" };

  private readonly delayMs: number;
  private readonly retryBaseMs: number;
  private readonly retryMaxMs: number;

  constructor(
    etag: string,
    private readonly options: AutosaveOptions<TDoc, TResult>,
  ) {
    this.etag = etag;
    this.delayMs = options.delayMs ?? 800;
    this.retryBaseMs = options.retryBaseMs ?? 2000;
    this.retryMaxMs = options.retryMaxMs ?? 30000;
  }

  get status(): SaveStatus {
    return this.state.status;
  }

  get currentEtag(): string {
    return this.etag;
  }

  /** True when there is anything the server has not acknowledged. */
  get hasUnsaved(): boolean {
    return this.pending !== null || this.inFlight;
  }

  /** Call on every edit with the latest full snapshot. */
  change(doc: TDoc): void {
    if (this.disposed) return;
    this.pending = doc;
    if (this.state.status === "conflict") return; // autosave stays stopped until the user resolves it
    if (!this.inFlight) this.setState({ status: "dirty" });
    this.schedule(this.delayMs);
  }

  /** Ctrl/Cmd+S, blur, or "Retry now": save immediately if there is anything to save. */
  flush(): void {
    if (this.disposed || this.state.status === "conflict") return;
    if (this.inFlight) {
      this.flushRequested = true;
      return;
    }
    if (this.pending !== null) {
      this.clearTimer();
      void this.run();
    }
  }

  /** After the user reloads the server copy: adopt its ETag and forget local unsent edits. */
  reset(etag: string): void {
    this.clearTimer();
    this.controller?.abort();
    this.etag = etag;
    this.pending = null;
    this.failures = 0;
    this.flushRequested = false;
    this.setState({ status: "saved" });
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimer();
    this.controller?.abort();
  }

  private schedule(ms: number): void {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.inFlight) void this.run();
    }, ms);
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private setState(state: SaveState): void {
    this.state = state;
    this.options.onState(state);
  }

  private async run(): Promise<void> {
    const doc = this.pending;
    if (doc === null || this.inFlight || this.disposed) return;

    this.pending = null;
    this.inFlight = true;
    this.flushRequested = false;
    this.controller = new AbortController();
    this.setState({ status: "saving" });

    try {
      const { etag, result } = await this.options.save(doc, this.etag, this.controller.signal);
      if (this.disposed) return;
      this.inFlight = false;
      this.etag = etag;
      this.failures = 0;
      this.options.onSaved(result, doc);

      if (this.pending !== null) {
        // Edits arrived while saving: they are not saved yet, so never report "saved" here.
        this.setState({ status: "dirty" });
        if (this.flushRequested) void this.run();
        else if (this.timer === null) this.schedule(this.delayMs);
      } else {
        this.setState({ status: "saved" });
      }
    } catch (e) {
      this.inFlight = false;
      if (this.disposed || (e instanceof DOMException && e.name === "AbortError")) return;

      // Keep the unsent snapshot unless a newer one has arrived meanwhile.
      this.pending ??= doc;

      if (e instanceof ApiError && e.status === 412) {
        this.clearTimer();
        this.setState({ status: "conflict" });
      } else if (e instanceof NetworkError || (e instanceof ApiError && (e.status >= 500 || e.status === 429))) {
        this.failures++;
        this.setState({ status: "offline" });
        this.schedule(Math.min(this.retryMaxMs, this.retryBaseMs * 2 ** (this.failures - 1)));
      } else {
        // Rejected by the server (e.g. 422): retrying the same snapshot cannot succeed; wait for an edit.
        this.clearTimer();
        this.setState({ status: "error", message: e instanceof Error ? e.message : "The resume could not be saved." });
      }
    }
  }
}
