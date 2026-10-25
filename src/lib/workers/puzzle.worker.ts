/**
 * The puzzle worker: connects the job host to the worker's message port. Started by
 * `createPuzzleClient` (client.ts); everything else lives in host.ts and run-job.ts.
 */
import { createJobHost } from './host';

const host = createJobHost((event) => postMessage(event));
addEventListener('message', (e: MessageEvent) => void host.handle(e.data));
