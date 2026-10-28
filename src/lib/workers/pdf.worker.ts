/**
 * The PDF worker: pdf-lib, fontkit and the renderers. Started by createPdfClient when a
 * visitor first interacts with a tool, so the code has loaded by the time they press
 * Download PDF. Posts `ready` once loaded.
 */
import { fetchFonts } from './pdf-fonts';
import { createPdfHost } from './pdf-host';
import { PDF_PROTOCOL_VERSION } from './pdf-protocol';

const host = createPdfHost((event, transfer) => postMessage(event, { transfer: transfer ?? [] }), fetchFonts);
addEventListener('message', (e: MessageEvent) => void host.handle(e.data));
postMessage({ type: 'ready', protocolVersion: PDF_PROTOCOL_VERSION });
