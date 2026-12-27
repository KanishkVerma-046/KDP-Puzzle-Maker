import { describe, expect, it, vi } from 'vitest';
import { loadFontBytes, inspectPdf } from '@lib/pdf/__tests__/harness';
import { otf } from '@lib/pdf/__tests__/seller-fonts';
import { createPdfClient, READ_FONT_TIMEOUT_MS, type PdfWorkerLike } from './pdf-client';
import { createPdfHost } from './pdf-host';
import { defaultBookSpec, defaultSection } from '@lib/book/spec';

const buffer = (bytes: Uint8Array) => bytes.slice().buffer;
const client = () => createPdfClient({ createWorker: null, createHost: async (post) => createPdfHost(post, (ids) => Promise.resolve(loadFontBytes(ids))) });

describe('a seller font through the PDF client (R14)', () => {
  it('reads it, and exports a book with it', async () => {
    const pdf = client();
    const bytes = buffer(otf());
    const data = await pdf.readFont({ fileName: 'Mine.otf', bytes });
    expect(data.fileName).toBe('Mine.otf');
    const spec = { ...defaultBookSpec(), titleFont: 'Mine.otf', sections: [{ ...defaultSection('sudoku', 's1'), count: 20, perPage: 1 }] };
    const { blob } = await pdf.exportBook(spec, { font: { fileName: 'Mine.otf', bytes }, creationDate: '2026-01-01' });
    const fonts = (await inspectPdf(new Uint8Array(await blob.arrayBuffer()))).fonts.map((f) => f.baseFont);
    expect(fonts.some((f) => f.includes('AtkinsonHyperlegible'))).toBe(true);
    // Without the file the same book is refused, never made with another look.
    await expect(pdf.exportBook(spec, { creationDate: '2026-01-01' })).rejects.toThrow(/font/);
  }, 60_000);

  it('rejects with the reason, and gives up on a read that never ends', async () => {
    await expect(client().readFont({ fileName: 'a.ttf', bytes: new ArrayBuffer(20) })).rejects.toMatchObject({ code: 'fonts' });
    vi.useFakeTimers();
    const terminate = vi.fn();
    const silent: PdfWorkerLike = { postMessage: () => {}, addEventListener: () => {}, terminate };
    const read = createPdfClient({ createWorker: () => silent }).readFont({ fileName: 'a.ttf', bytes: new ArrayBuffer(20) });
    const refused = expect(read).rejects.toThrow(/too long/);
    await vi.advanceTimersByTimeAsync(READ_FONT_TIMEOUT_MS);
    await refused;
    expect(terminate).toHaveBeenCalled();
    vi.useRealTimers();
  });
});
