/**
 * Lets other tasks (input, rendering, incoming messages) run, then resumes.
 * `scheduler.yield()` where available (resumes ahead of other queued work), else a
 * MessageChannel round trip, else `setTimeout(0)`. MessageChannel comes before timers
 * because chained `setTimeout(0)` calls are clamped to 4 ms after a few levels, which
 * would add over a second to a 300-puzzle book.
 */
export function yieldToEventLoop(): Promise<void> {
  const { scheduler } = globalThis as { scheduler?: { yield?: () => Promise<void> } };
  if (typeof scheduler?.yield === 'function') return scheduler.yield();
  if (typeof MessageChannel === 'function') {
    return new Promise((resolve) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => {
        port1.close();
        resolve();
      };
      port2.postMessage(null);
    });
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}
