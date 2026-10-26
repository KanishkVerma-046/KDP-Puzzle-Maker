import type { PathCommand, Point } from './page';

/** Control point distance for a quarter circle drawn as one cubic Bézier. */
const KAPPA = 0.5522847498307936;

/**
 * A capsule (stadium) outline around the segment a–b: two half circles of `radius` around
 * a and b joined by straight sides. a and b must differ.
 */
export function capsulePath(a: Point, b: Point, radius: number): PathCommand[] {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length === 0) throw new Error('A capsule needs two different end points.');
  const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  const n = { x: -u.y, y: u.x };
  const neg = (p: Point) => ({ x: -p.x, y: -p.y });
  const at = (c: Point, d: Point) => ({ x: c.x + radius * d.x, y: c.y + radius * d.y });
  // Quarter circle around c from direction `from` to direction `to` (perpendicular unit vectors).
  const quarter = (c: Point, from: Point, to: Point): PathCommand => ({
    op: 'C',
    x1: c.x + radius * (from.x + KAPPA * to.x),
    y1: c.y + radius * (from.y + KAPPA * to.y),
    x2: c.x + radius * (to.x + KAPPA * from.x),
    y2: c.y + radius * (to.y + KAPPA * from.y),
    ...at(c, to),
  });
  return [
    { op: 'M', ...at(a, n) },
    { op: 'L', ...at(b, n) },
    quarter(b, n, u),
    quarter(b, u, neg(n)),
    { op: 'L', ...at(a, neg(n)) },
    quarter(a, neg(n), neg(u)),
    quarter(a, neg(u), n),
    { op: 'Z' },
  ];
}
