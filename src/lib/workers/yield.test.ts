import { describe, expect, it } from 'vitest';
import { yieldToEventLoop } from './yield';

describe('yieldToEventLoop', () => {
  it('resolves after pending timers and messages get a turn', async () => {
    let timerRan = false;
    setTimeout(() => (timerRan = true), 0);
    // A few yields: MessageChannel tasks and timers share no ordering guarantee.
    for (let i = 0; i < 20 && !timerRan; i++) await yieldToEventLoop();
    expect(timerRan).toBe(true);
  });

  it('does not resolve synchronously', async () => {
    let resolved = false;
    const p = yieldToEventLoop().then(() => (resolved = true));
    await Promise.resolve();
    expect(resolved).toBe(false);
    await p;
    expect(resolved).toBe(true);
  });
});
