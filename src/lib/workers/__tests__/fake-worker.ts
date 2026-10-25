import type { WorkerLike } from '../client';
import { createJobHost } from '../host';
import type { WorkerEvent, WorkerRequest } from '../protocol';

type Listener = (event: { data?: unknown; message?: string }) => void;

/**
 * An in-memory stand-in for the puzzle worker: runs the real job host, clones every
 * message both ways (like postMessage) and delivers asynchronously. After
 * `terminate()` nothing more is delivered, like a real worker.
 */
export class FakeWorker implements WorkerLike {
  terminated = false;
  readonly received: WorkerRequest[] = [];
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly host = createJobHost((e) => this.emit(this.rewrite(structuredClone(e))));

  /** Test hook: change each event before it is delivered. */
  constructor(private readonly rewrite: (e: WorkerEvent) => unknown = (e) => e) {}

  postMessage(message: WorkerRequest): void {
    if (this.terminated) return;
    const data = structuredClone(message);
    this.received.push(data);
    setTimeout(() => {
      if (!this.terminated) void this.host.handle(data);
    }, 0);
  }

  terminate(): void {
    this.terminated = true;
  }

  addEventListener(type: string, listener: Listener): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)?.add(listener);
  }

  /** Simulates an uncaught error inside the worker. */
  crash(message: string): void {
    this.dispatch('error', { message });
  }

  /** Simulates a message that could not be deserialized. */
  garble(): void {
    this.dispatch('messageerror', {});
  }

  private emit(data: unknown): void {
    this.dispatch('message', { data });
  }

  private dispatch(type: string, event: { data?: unknown; message?: string }): void {
    setTimeout(() => {
      if (this.terminated) return;
      for (const listener of this.listeners.get(type) ?? []) listener(event);
    }, 0);
  }
}
