import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as fontkitModule from '@pdf-lib/fontkit';
import { unwrapFontkit } from '../fontkit';
import { PDF_CHARSET } from '../fonts';

/*
 * Test fonts for the seller-font feature (R14), made at test time from the repo's OFL
 * Atkinson Hyperlegible: the TTF as it is (or with patched licence bits), and an OTF with
 * CFF outlines built from its glyphs. Never shipped or distributed.
 */

const fontkit = unwrapFontkit(fontkitModule);
export const atkinson = (): Uint8Array => new Uint8Array(readFileSync(join(process.cwd(), 'src/assets/fonts-pdf/atkinson-hyperlegible/AtkinsonHyperlegible-Bold.ttf')));

const u16 = (n: number) => [(n >> 8) & 255, n & 255];
const u32 = (n: number) => [...u16(n >>> 16), ...u16(n & 0xffff)];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

function tables(font: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const found = new Map<string, Uint8Array>();
  for (let i = 0; i < view.getUint16(4); i++) {
    const at = 12 + 16 * i;
    const tag = String.fromCharCode(...font.subarray(at, at + 4));
    found.set(tag, font.slice(view.getUint32(at + 8), view.getUint32(at + 8) + view.getUint32(at + 12)));
  }
  return found;
}

function sfnt(version: string, parts: Map<string, Uint8Array | number[]>): Uint8Array {
  const tags = [...parts.keys()].sort();
  const head = [...ascii(version), ...u16(tags.length), ...u16(16), ...u16(0), ...u16(0)];
  let offset = 12 + 16 * tags.length;
  const records: number[] = [];
  const body: number[] = [];
  for (const tag of tags) {
    const data = [...parts.get(tag)!];
    records.push(...ascii(tag), ...u32(0), ...u32(offset), ...u32(data.length));
    while (data.length % 4) data.push(0);
    body.push(...data);
    offset += data.length;
  }
  return Uint8Array.from([...head, ...records, ...body]);
}

/** The font's bytes with its OS/2 licence bits (fsType) set to `bits`. */
export function withFsType(font: Uint8Array, bits: number): Uint8Array {
  const parts = tables(font);
  parts.get('OS/2')!.set(u16(bits), 8);
  return sfnt('\0\x01\0\0', parts);
}

/** The font's bytes with one more (empty) table, such as `fvar` or `COLR`. */
export function withTable(font: Uint8Array, tag: string): Uint8Array {
  const parts = tables(font);
  parts.set(tag, new Uint8Array(32));
  return sfnt('\0\x01\0\0', parts);
}

/** One table of a font, such as `CFF `. */
export const tableOf = (font: Uint8Array, tag: string): Uint8Array => tables(font).get(tag)!;

/** The font's bytes with its character map marked as a symbol encoding (platform 3, encoding 0). */
export function withSymbolCmap(font: Uint8Array): Uint8Array {
  const parts = tables(font);
  const table = parts.get('cmap')!;
  const view = new DataView(table.buffer, table.byteOffset, table.byteLength);
  // Keep one Windows subtable, as a symbol one.
  let at = 0;
  for (let i = 0; i < view.getUint16(2); i++) if (view.getUint16(4 + 8 * i) === 3) at = view.getUint32(8 + 8 * i);
  parts.set('cmap', Uint8Array.from([...u16(0), ...u16(1), ...u16(3), ...u16(0), ...u32(12), ...table.subarray(at)]));
  return sfnt('\0\x01\0\0', parts);
}

/** An OTF like `otf()` whose `ch` is mapped to an empty glyph. */
export const withBlankGlyph = (ch: string): Uint8Array => otf(PDF_CHARSET, { blank: ch });

/* CFF */
const int = (n: number) => [28, ...u16(n & 0xffff)];
const offset = (n: number) => [29, ...u32(n)];
function index(items: number[][]): number[] {
  if (items.length === 0) return [0, 0];
  const offsets = [1];
  for (const item of items) offsets.push(offsets.at(-1)! + item.length);
  return [...u16(items.length), 4, ...offsets.flatMap(u32), ...items.flat()];
}

interface Command {
  command: string;
  args: number[];
}

function charstring(advance: number, commands: readonly Command[]): number[] {
  const out: number[] = [];
  let width: number[] = int(advance);
  let x = 0;
  let y = 0;
  const rel = (px: number, py: number) => {
    const [nx, ny] = [Math.round(px), Math.round(py)];
    out.push(...int(nx - x), ...int(ny - y));
    [x, y] = [nx, ny];
  };
  let at = [0, 0];
  for (const { command, args } of commands) {
    const [a, b, c, d, e, f] = args as [number, number, number, number, number, number];
    if (command === 'moveTo') {
      out.push(...width);
      width = [];
      rel(a, b);
      out.push(21);
      at = [a, b];
    } else if (command === 'lineTo') {
      rel(a, b);
      out.push(5);
      at = [a, b];
    } else if (command === 'quadraticCurveTo') {
      rel(at[0]! + (2 / 3) * (a - at[0]!), at[1]! + (2 / 3) * (b - at[1]!));
      rel(c + (2 / 3) * (a - c), d + (2 / 3) * (b - d));
      rel(c, d);
      out.push(8);
      at = [c, d];
    } else if (command === 'bezierCurveTo') {
      rel(a, b);
      rel(c, d);
      rel(e, f);
      out.push(8);
      at = [e, f];
    }
  }
  return [...out, ...width, 14];
}

/** A format 4 cmap for BMP characters mapped to glyph ids 1… in order. */
function cmap(chars: readonly string[]): number[] {
  const map = chars.map((ch, i) => [ch.codePointAt(0)!, i + 1] as const).sort((a, b) => a[0] - b[0]);
  const segments = [...map.map(([code, gid]) => ({ start: code, end: code, delta: (gid - code) & 0xffff })), { start: 0xffff, end: 0xffff, delta: 1 }];
  const n = segments.length;
  const entry = 2 ** Math.floor(Math.log2(n));
  const sub = [
    ...u16(n * 2),
    ...u16(entry * 2),
    ...u16(Math.log2(entry)),
    ...u16(2 * (n - entry)),
    ...segments.flatMap((s) => u16(s.end)),
    ...u16(0),
    ...segments.flatMap((s) => u16(s.start)),
    ...segments.flatMap((s) => u16(s.delta)),
    ...segments.flatMap(() => u16(0)),
  ];
  return [...u16(0), ...u16(1), ...u16(3), ...u16(1), ...u32(12), ...u16(4), ...u16(sub.length + 6), ...u16(0), ...sub];
}

/** An OpenType font with CFF outlines, holding `chars` of Atkinson Hyperlegible Bold. */
export function otf(chars: string = PDF_CHARSET, { blank, cid = false }: { blank?: string; cid?: boolean } = {}): Uint8Array {
  const source = atkinson();
  const font = fontkit.create(source) as unknown as {
    glyphForCodePoint(code: number): { advanceWidth: number; path: { commands: Command[] } };
  };
  const list = [...new Set([...chars])];
  const glyphs = [{ advance: 500, commands: [] as Command[] }, ...list.map((ch) => {
    const g = font.glyphForCodePoint(ch.codePointAt(0)!);
    return { advance: g.advanceWidth, commands: ch === blank ? [] : g.path.commands };
  })];
  const charStrings = index(glyphs.map((g) => charstring(g.advance, g.commands)));
  const charset = [2, ...u16(1), ...u16(glyphs.length - 2)];
  const privateDict = [...int(0), 20, ...int(0), 21];
  const header = [1, 0, 4, 4];
  const name = index([ascii('KPMTest-Bold')]);
  const topDict = (charsetAt: number, stringsAt: number, privateAt: number) =>
    // ROS (12 30) first marks a CID-keyed font.
    index([[...(cid ? [...int(0), ...int(0), ...int(0), 12, 30] : []), ...offset(charsetAt), 15, ...offset(stringsAt), 17, ...offset(privateDict.length), ...offset(privateAt), 18]]);
  const before = header.length + name.length + topDict(0, 0, 0).length + 2 + 2;
  const cff = [...header, ...name, ...topDict(before, before + charset.length, before + charset.length + charStrings.length), ...index([]), ...index([]), ...charset, ...charStrings, ...privateDict];

  const src = tables(source);
  const hhea = [...src.get('hhea')!];
  hhea.splice(34, 2, ...u16(glyphs.length));
  return sfnt(
    'OTTO',
    new Map<string, Uint8Array | number[]>([
      ['CFF ', cff],
      ['OS/2', src.get('OS/2')!],
      ['cmap', cmap(list)],
      ['head', src.get('head')!],
      ['hhea', hhea],
      ['hmtx', glyphs.flatMap((g) => [...u16(g.advance), ...u16(0)])],
      ['maxp', [...u32(0x00005000), ...u16(glyphs.length)]],
      ['name', src.get('name')!],
      ['post', [...u32(0x00030000), ...new Array(28).fill(0)]],
    ]),
  );
}
