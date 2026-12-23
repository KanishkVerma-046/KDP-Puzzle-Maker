import { describe, expect, it, vi } from 'vitest';
import type { JobEvent } from './protocol';
import { runJob } from './run-job';
import { mazeItem, mixedJob } from './__tests__/fixtures';

const verify = vi.hoisted(() => vi.fn(() => ({ ok: false, problems: ['The maze is not connected.'] })));
vi.mock('@lib/puzzles', async (actual) => ({ ...(await actual<typeof import('@lib/puzzles')>()), verifyMaze: verify }));

describe('runJob checks every maze', () => {
  it('runs verifyMaze and hands out no maze that fails it', async () => {
    const events: JobEvent[] = [];
    await runJob(mixedJob({ items: [mazeItem('maze-1', 4, 4)] }), (e) => events.push(e), () => false);
    expect(verify).toHaveBeenCalledTimes(1);
    expect(events.filter((e) => e.type === 'item')).toEqual([]);
    expect(events.at(-1)).toMatchObject({ type: 'fatal', code: 'item-failed' });
    expect(events.find((e) => e.type === 'item-error')).toMatchObject({ message: 'The maze failed its check: The maze is not connected.' });
  });
});
