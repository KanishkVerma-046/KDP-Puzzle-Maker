import { describe, expect, it } from 'vitest';
import { createJobHost } from './host';
import { PROTOCOL_VERSION, type WorkerEvent } from './protocol';
import { mazeItem, mixedJob } from './__tests__/fixtures';

const run = (job = mixedJob(), protocolVersion = PROTOCOL_VERSION) => ({ type: 'run', protocolVersion, job });

function host() {
  const posted: WorkerEvent[] = [];
  return { posted, host: createJobHost((e) => posted.push(e)) };
}

describe('createJobHost', () => {
  it('runs a job and addresses every event to it', async () => {
    const { posted, host: h } = host();
    await h.handle(run());
    expect(posted.every((e) => e.jobId === 'job-1' && e.protocolVersion === PROTOCOL_VERSION)).toBe(true);
    expect(posted.filter((e) => e.type === 'item')).toHaveLength(3);
    expect(posted.at(-1)).toMatchObject({ type: 'complete', total: 3 });
  });

  it('rejects a run with another protocol version, naming both versions', async () => {
    const { posted, host: h } = host();
    await h.handle(run(mixedJob(), 99));
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ type: 'fatal', code: 'protocol', jobId: 'job-1' });
    expect(posted[0]?.type === 'fatal' && posted[0].message).toMatch(/version 99.*version 1/);
  });

  it.each([
    ['null', null],
    ['a string', 'run'],
    ['an unknown type', { type: 'explode', protocolVersion: PROTOCOL_VERSION }],
    ['a run without a job', { type: 'run', protocolVersion: PROTOCOL_VERSION }],
  ])('rejects %s as a protocol error', async (_name, message) => {
    const { posted, host: h } = host();
    await h.handle(message);
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ type: 'fatal', code: 'protocol', protocolVersion: PROTOCOL_VERSION });
  });

  it('stops a running job on a cancel message', async () => {
    const posted: WorkerEvent[] = [];
    const items = Array.from({ length: 5 }, (_, i) => mazeItem(`m-${i}`));
    const h = createJobHost((e) => {
      posted.push(e);
      // The page's cancel arrives while the job is running.
      if (e.type === 'item' && e.index === 1) {
        void h.handle({ type: 'cancel', protocolVersion: PROTOCOL_VERSION, jobId: 'job-1' });
      }
    });
    await h.handle(run(mixedJob({ items })));
    expect(posted.filter((e) => e.type === 'item').map((e) => e.type === 'item' && e.index)).toEqual([0, 1]);
    expect(posted.at(-1)).toMatchObject({ type: 'cancelled', done: 2, total: 5 });
  });

  it('ignores a cancel for another job', async () => {
    const posted: WorkerEvent[] = [];
    const h = createJobHost((e) => {
      posted.push(e);
      if (e.type === 'item' && e.index === 0) {
        void h.handle({ type: 'cancel', protocolVersion: PROTOCOL_VERSION, jobId: 'other' });
      }
    });
    await h.handle(run());
    expect(posted.at(-1)).toMatchObject({ type: 'complete' });
  });

  it('refuses a second job while one is running', async () => {
    const { posted, host: h } = host();
    const first = h.handle(run());
    await h.handle(run(mixedJob({ jobId: 'job-2' })));
    await first;
    expect(posted.filter((e) => e.jobId === 'job-2')).toEqual([
      expect.objectContaining({ type: 'fatal', code: 'busy' }),
    ]);
    expect(posted.filter((e) => e.jobId === 'job-1').at(-1)).toMatchObject({ type: 'complete' });
  });

  it('accepts a new job after the previous one finished', async () => {
    const { posted, host: h } = host();
    await h.handle(run());
    await h.handle(run(mixedJob({ jobId: 'job-2' })));
    expect(posted.filter((e) => e.jobId === 'job-2').at(-1)).toMatchObject({ type: 'complete' });
  });
});
