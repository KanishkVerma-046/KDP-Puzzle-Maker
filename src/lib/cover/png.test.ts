import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { getTrim } from '@lib/kdp';
import { crc32, createPngEncoder, pixelsPerMetre } from './png';
import { renderStrips, stripRows, templatePng, type CanvasLike, type Context2D } from './raster';
import { coverTemplate } from './template';
import { templateDrawing } from './drawing';

interface Chunk {
  type: string;
  data: Uint8Array;
}

/** Splits a PNG into chunks, checking the signature and every CRC. */
function readPng(bytes: Uint8Array): Chunk[] {
  expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: Chunk[] = [];
  for (let o = 8; o < bytes.length; ) {
    const length = view.getUint32(o);
    const name = bytes.subarray(o + 4, o + 8);
    const data = bytes.subarray(o + 8, o + 8 + length);
    expect(view.getUint32(o + 8 + length)).toBe(crc32(name, data));
    chunks.push({ type: new TextDecoder().decode(name), data });
    o += 12 + length;
  }
  return chunks;
}

/** IHDR, pHYs and the decoded pixel rows (filter bytes removed). */
function decode(bytes: Uint8Array) {
  const chunks = readPng(bytes);
  expect(chunks[0]!.type).toBe('IHDR');
  expect(chunks.at(-1)!.type).toBe('IEND');
  const ihdr = new DataView(chunks[0]!.data.buffer, chunks[0]!.data.byteOffset, 13);
  const width = ihdr.getUint32(0);
  const height = ihdr.getUint32(4);
  const colorType = chunks[0]!.data[9]!;
  const phys = chunks.find((c) => c.type === 'pHYs')!;
  const pv = new DataView(phys.data.buffer, phys.data.byteOffset, 9);
  const idat = Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data));
  const raw = inflateSync(idat);
  const channels = colorType === 6 ? 4 : 3;
  const stride = 1 + width * channels;
  expect(raw.length).toBe(height * stride);
  const pixels = new Uint8Array(width * height * channels);
  for (let y = 0; y < height; y++) {
    expect(raw[y * stride]).toBe(0);
    pixels.set(raw.subarray(y * stride + 1, (y + 1) * stride), y * width * channels);
  }
  return { width, height, colorType, ppmX: pv.getUint32(0), ppmY: pv.getUint32(4), unit: phys.data[8], pixels, types: chunks.map((c) => c.type) };
}

const blobBytes = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

describe('PNG encoder', () => {
  it('writes the size, colour type and a 300 DPI pHYs chunk', async () => {
    const enc = createPngEncoder({ width: 3, height: 2, alpha: true, dpi: 300 });
    const rgba = new Uint8Array(3 * 2 * 4).map((_, i) => i);
    await enc.addRows(rgba.subarray(0, 12), 1);
    await enc.addRows(rgba.subarray(12), 1);
    const png = decode(await blobBytes(await enc.finish()));
    expect(png).toMatchObject({ width: 3, height: 2, colorType: 6, ppmX: 11811, ppmY: 11811, unit: 1 });
    expect(png.types.slice(0, 2)).toEqual(['IHDR', 'pHYs']);
    expect([...png.pixels]).toEqual([...rgba]);
  });

  it('drops alpha for an opaque (white) image', async () => {
    const enc = createPngEncoder({ width: 2, height: 1, alpha: false, dpi: 300 });
    await enc.addRows(new Uint8Array([1, 2, 3, 255, 4, 5, 6, 255]), 1);
    const png = decode(await blobBytes(await enc.finish()));
    expect(png.colorType).toBe(2);
    expect([...png.pixels]).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('300 DPI is 11811 pixels per metre', () => {
    expect(pixelsPerMetre(300)).toBe(11811);
  });

  it('refuses a short or overlong image', async () => {
    const enc = createPngEncoder({ width: 1, height: 2, alpha: true, dpi: 300 });
    await expect(enc.addRows(new Uint8Array(12), 3)).rejects.toThrow(/Too many rows/);
    await enc.addRows(new Uint8Array(4), 1);
    await expect(enc.finish()).rejects.toThrow(/Only 1 of 2 rows/);
  });
});

/**
 * A software canvas good enough for the strip logic: solid and translucent rectangles
 * (pixel centres inside the rectangle), clearRect and getImageData; lines and text are
 * left out (they go through the same row offset, checked in a real browser).
 */
function fakeCanvas(width: number, height: number): CanvasLike & { pixels: () => Uint8ClampedArray } {
  let data = new Uint8ClampedArray(width * height * 4);
  let w = width;
  let h = height;
  const ctx: Context2D = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    setLineDash() {},
    fillRect(x: number, y: number, rw: number, rh: number) {
      const hex = String(ctx.fillStyle);
      const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const a = ctx.globalAlpha;
      // Pixels whose centre lies inside: ceil(edge - 0.5) up to the far edge.
      const [x0, x1] = [Math.max(0, Math.ceil(x - 0.5)), Math.min(w, Math.ceil(x + rw - 0.5))];
      const [y0, y1] = [Math.max(0, Math.ceil(y - 0.5)), Math.min(h, Math.ceil(y + rh - 0.5))];
      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          const i = (py * w + px) * 4;
          const da = data[i + 3]! / 255;
          const oa = a + da * (1 - a);
          for (let c = 0; c < 3; c++) data[i + c] = Math.round(oa ? (rgb[c]! * a + data[i + c]! * da * (1 - a)) / oa : 0);
          data[i + 3] = Math.round(oa * 255);
        }
      }
    },
    strokeRect() {},
    clearRect() {
      data.fill(0);
    },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fillText() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    getImageData(_x: number, _y: number, gw: number, gh: number) {
      return { data: data.slice(0, gw * gh * 4) };
    },
  } as unknown as Context2D;
  return {
    get width() {
      return w;
    },
    set width(v: number) {
      w = v;
      data = new Uint8ClampedArray(w * h * 4);
    },
    get height() {
      return h;
    },
    set height(v: number) {
      h = v;
      data = new Uint8ClampedArray(w * h * 4);
    },
    getContext: () => ctx,
    pixels: () => data,
  };
}

describe('PNG in strips', () => {
  it('sizes strips under the pixel cap', () => {
    expect(stripRows(5585, 4_000_000)).toBe(716);
    expect(stripRows(5585 * 10, 100)).toBe(1);
  });

  it('assembles strips into the same image as one pass (a small cover)', async () => {
    const template = coverTemplate({ trim: getTrim('5x8'), pageCount: 120, paper: 'black-white' });
    const scale = 12; // 12 px per inch keeps the fake canvas fast
    const width = Math.ceil(template.width * scale);
    const height = Math.ceil(template.height * scale);
    const ops = templateDrawing(template);
    const render = async (maxStripPixels: number) => {
      const out = new Uint8Array(width * height * 4);
      const tops: number[] = [];
      await renderStrips(
        { width, height, scale, ops, background: 'transparent', fontFamily: 'x', maxStripPixels, createCanvas: fakeCanvas },
        async (rgba, rows, top) => {
          tops.push(top);
          out.set(rgba.subarray(0, rows * width * 4), top * width * 4);
        },
      );
      return { out, tops };
    };
    const single = await render(Infinity);
    const strips = await render(width * 7); // 7 rows a strip; the last strip is shorter
    expect(single.tops).toEqual([0]);
    expect(strips.tops.length).toBe(Math.ceil(height / 7));
    expect(strips.out).toEqual(single.out);
    expect(single.out.some((v) => v !== 0)).toBe(true);
  });

  it('writes the template at 300 DPI, every side rounded up', async () => {
    const template = coverTemplate({ trim: getTrim('5x8'), pageCount: 24, paper: 'black-white' });
    const blob = await templatePng(template, { background: 'white', createCanvas: fakeCanvas });
    const png = decode(await blobBytes(blob));
    expect(png.width).toBe(Math.ceil(template.width * 300));
    expect(png.height).toBe(Math.ceil(template.height * 300));
    expect(png.width).toBe(template.pixels.width);
    expect(png.colorType).toBe(2);
    expect(png.ppmX).toBe(11811);
  });
});
