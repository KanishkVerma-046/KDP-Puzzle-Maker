import { loadFontBytes } from '../../pdf/__tests__/harness';
import type { PdfWorkerLike } from '../pdf-client';
import { createPdfHost, type FontLoader } from '../pdf-host';
import { PDF_PROTOCOL_VERSION } from '../pdf-protocol';

/** The PDF fonts from the repo, as a worker would fetch them. */
export const localFonts: FontLoader = async (ids) => loadFontBytes(ids);

/** Runs the real host, cloning messages both ways and delivering them asynchronously. */
export class FakePdfWorker implements PdfWorkerLike {
  terminated = false;
  private listeners = new Map<string, ((e: { data?: unknown; message?: string }) => void)[]>();
  private host = createPdfHost((e) => this.emit(structuredClone(e)), localFonts);
  /** Every message the page posted. */
  posted: unknown[] = [];

  constructor() {
    setTimeout(() => this.emit({ type: 'ready', protocolVersion: PDF_PROTOCOL_VERSION }), 0);
  }
  postMessage(message: unknown) {
    const data = structuredClone(message);
    this.posted.push(data);
    setTimeout(() => void this.host.handle(data), 0);
  }
  terminate() {
    this.terminated = true;
  }
  addEventListener(type: string, listener: (e: { data?: unknown; message?: string }) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  dispatch(type: string, event: { data?: unknown; message?: string }) {
    if (!this.terminated) for (const l of this.listeners.get(type) ?? []) l(event);
  }
  emit(data: unknown) {
    this.dispatch('message', { data });
  }
}
