/**
 * Runs a job in the current thread and returns its results: for build time, where pages
 * render a sample puzzle as static HTML. Same `runJob` as the worker, so a page's sample
 * equals what the worker makes from the same job. Never use it in the browser.
 */
import { PuzzleJobError, type JobResult } from './client';
import type { Job } from './protocol';
import { runJob } from './run-job';

export async function runJobNow(job: Job): Promise<JobResult[]> {
  const results: JobResult[] = [];
  let failure: PuzzleJobError | null = null;
  await runJob(
    job,
    (e) => {
      if (e.type === 'item' || e.type === 'item-error') results[e.index] = e;
      if (e.type === 'fatal') failure = new PuzzleJobError(e);
    },
    () => false,
  );
  if (failure) throw failure;
  return results;
}
