import { describe, expect, it } from 'vitest';
import { renderStrips, type CanvasLike, type Context2D } from './raster';

// A large cover takes seconds to draw: the page must get a turn between the steps.
describe('PNG strips', () => {
  it('lets the page run before each strip is drawn and before it is encoded', async () => {
    const log: string[] = [];
    const ctx = new Proxy({}, {
      get: (_, key) => key === 'getImageData' ? () => (log.push('read'), { data: new Uint8ClampedArray(16) }) : () => {},
      set: () => true,
    }) as unknown as Context2D;
    const canvas: CanvasLike = { width: 0, height: 0, getContext: () => ctx };
    await renderStrips(
      { width: 2, height: 4, scale: 1, ops: [], background: 'white', fontFamily: 'x', maxStripPixels: 4, createCanvas: () => canvas, pause: async () => void log.push('pause') },
      async () => void log.push('encode'),
    );
    expect(log).toEqual(['pause', 'read', 'pause', 'encode', 'pause', 'read', 'pause', 'encode']);
  });
});
