/**
 * The worker side of the protocol, without the Worker global: checks each incoming
 * message, runs one job at a time with `runJob` and addresses its events. The worker
 * file only connects this to `self`, so the logic is testable in Vitest.
 */
import { PROTOCOL_VERSION, type ErrorCode, type Job, type WorkerEvent } from './protocol';
import { runJob, type RunJobOptions } from './run-job';
import { yieldToEventLoop } from './yield';

export interface JobHost {
  /** Handles one message from the page. Resolves when a started job has ended. */
  handle(message: unknown): Promise<void>;
}

export function createJobHost(
  post: (event: WorkerEvent) => void,
  // Yield between items so a cancel message can be received mid-job.
  options: RunJobOptions = { pause: yieldToEventLoop },
): JobHost {
  let running: { jobId: string; cancelled: boolean } | null = null;

  const fail = (jobId: string, message: string, code: ErrorCode = 'protocol') => {
    post({ type: 'fatal', code, message, protocolVersion: PROTOCOL_VERSION, jobId });
  };

  return {
    async handle(message) {
      if (typeof message !== 'object' || message === null) {
        fail('', `Expected a message object, got ${message === null ? 'null' : typeof message}.`);
        return;
      }
      const m = message as { type?: unknown; protocolVersion?: unknown; jobId?: unknown; job?: unknown };
      const job = typeof m.job === 'object' && m.job !== null ? (m.job as Job) : undefined;
      const rawJobId = m.type === 'run' ? job?.jobId : m.jobId;
      const jobId = typeof rawJobId === 'string' ? rawJobId : '';

      if (m.protocolVersion !== PROTOCOL_VERSION) {
        fail(
          jobId,
          `The page sent protocol version ${String(m.protocolVersion)}, but this worker speaks ` +
            `version ${PROTOCOL_VERSION}. Reload the page to get matching code.`,
        );
        return;
      }
      if (m.type === 'cancel') {
        if (running && running.jobId === m.jobId) running.cancelled = true;
        return;
      }
      if (m.type !== 'run') {
        fail(jobId, `Unknown message type "${String(m.type)}". Expected "run" or "cancel".`);
        return;
      }
      if (!job) {
        fail(jobId, 'A run message needs a job object.');
        return;
      }
      if (running) {
        fail(jobId, `Job "${running.jobId}" is still running. Send one job at a time.`, 'busy');
        return;
      }

      const state = { jobId, cancelled: false };
      running = state;
      try {
        await runJob(job, (e) => post({ ...e, protocolVersion: PROTOCOL_VERSION, jobId }), () => state.cancelled, options);
      } finally {
        running = null;
      }
    },
  };
}
