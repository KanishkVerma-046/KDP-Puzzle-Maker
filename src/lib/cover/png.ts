/*
 * A small streaming PNG encoder: rows go in strip by strip and are compressed as they
 * arrive, so a cover larger than any one canvas can be written without holding the
 * whole image. Compression is the platform's own zlib (CompressionStream 'deflate',
 * Safari 16.4+, Chrome 80+, Firefox 113+, Node 18+), so there is no dependency. The pHYs
 * chunk stores the resolution, so design apps read the physical size (300 DPI).
 */

const SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const INCHES_PER_METRE = 1 / 0.0254;

let crcTable: Uint32Array | null = null;

/** CRC-32 (ISO 3309, as PNG uses it). */
export function crc32(...parts: Uint8Array[]): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const bytes of parts) for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  const name = new TextEncoder().encode(type);
  view.setUint32(0, data.length);
  out.set(name, 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(name, data));
  return out;
}

/** Pixels per metre for a DPI, as pHYs stores it (300 DPI → 11811). */
export const pixelsPerMetre = (dpi: number): number => Math.round(dpi * INCHES_PER_METRE);

export interface PngEncoderOptions {
  width: number;
  height: number;
  /** RGBA keeps transparency; RGB is smaller for an opaque image. */
  alpha: boolean;
  dpi: number;
}

export interface PngEncoder {
  /** Adds the next `rows` rows from RGBA pixels (canvas ImageData order), top to bottom. */
  addRows(rgba: Uint8Array | Uint8ClampedArray, rows: number): Promise<void>;
  /** The finished file, once every row has been added. */
  finish(): Promise<Blob>;
}

export function createPngEncoder({ width, height, alpha, dpi }: PngEncoderOptions): PngEncoder {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error(`A PNG needs whole positive dimensions, got ${width} × ${height}.`);
  }
  const channels = alpha ? 4 : 3;
  const stream = new CompressionStream('deflate');
  const writer = stream.writable.getWriter();
  const compressed: Uint8Array[] = [];
  // Drain the compressed side as it fills, so writes never wait on a full queue.
  const drained = (async () => {
    const reader = stream.readable.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      compressed.push(value);
    }
  })();
  let written = 0;

  return {
    async addRows(rgba, rows) {
      if (written + rows > height) throw new Error(`Too many rows: ${written + rows} of ${height}.`);
      if (rgba.length < rows * width * 4) throw new Error(`Expected ${rows * width * 4} bytes of RGBA, got ${rgba.length}.`);
      const stride = 1 + width * channels;
      const out = new Uint8Array(rows * stride);
      for (let y = 0; y < rows; y++) {
        // Filter type 0 (none): flat guide colours compress well without one.
        let o = y * stride + 1;
        let i = y * width * 4;
        if (alpha) {
          out.set(rgba.subarray(i, i + width * 4), o);
        } else {
          for (let x = 0; x < width; x++, i += 4, o += 3) {
            out[o] = rgba[i]!;
            out[o + 1] = rgba[i + 1]!;
            out[o + 2] = rgba[i + 2]!;
          }
        }
      }
      written += rows;
      await writer.write(out);
    },
    async finish() {
      if (written !== height) throw new Error(`Only ${written} of ${height} rows were added.`);
      await writer.close();
      await drained;
      const header = new Uint8Array(13);
      const h = new DataView(header.buffer);
      h.setUint32(0, width);
      h.setUint32(4, height);
      header[8] = 8; // bit depth
      header[9] = alpha ? 6 : 2; // RGBA or RGB
      // compression 0, filter 0, interlace 0
      const phys = new Uint8Array(9);
      const p = new DataView(phys.buffer);
      p.setUint32(0, pixelsPerMetre(dpi));
      p.setUint32(4, pixelsPerMetre(dpi));
      phys[8] = 1; // unit: metre
      const parts: Uint8Array[] = [SIGNATURE, chunk('IHDR', header), chunk('pHYs', phys)];
      for (const data of compressed) parts.push(chunk('IDAT', data));
      parts.push(chunk('IEND', new Uint8Array(0)));
      return new Blob(parts as BlobPart[], { type: 'image/png' });
    },
  };
}
