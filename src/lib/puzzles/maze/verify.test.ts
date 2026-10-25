import { describe, expect, it } from 'vitest';
import { generateMaze } from './generate';
import { WALL } from './grid';
import type { MazeEndpoints, MazeResult } from './types';
import { verifyMaze } from './verify';

const fresh = (endpoints: MazeEndpoints = 'corners'): MazeResult =>
  generateMaze({ cols: 8, rows: 6, algorithm: 'wilson', seed: 'verify', endpoints });
const problemsOf = (m: MazeResult) => verifyMaze(m).problems.join('\n');

/** A cell (not in the last column) whose east side is open, or closed. */
const eastOf = (m: MazeResult, open: boolean) =>
  m.cells.findIndex((w, i) => i % m.cols < m.cols - 1 && !(w & WALL.E) === open);

describe('verifyMaze()', () => {
  it('passes generated mazes', () => {
    expect(verifyMaze(fresh())).toEqual({ ok: true, problems: [] });
    expect(verifyMaze(fresh('farthest'))).toEqual({ ok: true, problems: [] });
  });

  it('flags walls that disagree between neighbours', () => {
    const m = fresh();
    const i = eastOf(m, true);
    m.cells[i] |= WALL.E; // closed from the west side only
    expect(problemsOf(m)).toMatch(new RegExp(`[Ww]all.*cell ${i}.*cell ${i + 1}`));
  });

  it('flags a loop (an extra passage)', () => {
    const m = fresh();
    const i = eastOf(m, false);
    m.cells[i] &= ~WALL.E;
    m.cells[i + 1] &= ~WALL.W;
    expect(problemsOf(m)).toMatch(/passages/);
  });

  it('flags a disconnected maze', () => {
    const m = fresh();
    const i = eastOf(m, true);
    m.cells[i] |= WALL.E;
    m.cells[i + 1] |= WALL.W;
    expect(problemsOf(m)).toMatch(/not connected/);
  });

  it('flags a hole in the outer boundary', () => {
    const m = fresh();
    const topRight = m.cols - 1;
    m.cells[topRight] &= ~WALL.E;
    expect(problemsOf(m)).toMatch(new RegExp(`[Oo]uter wall.*cell ${topRight}`));
  });

  it('flags a closed opening', () => {
    const m = fresh();
    m.cells[m.start] |= WALL.N;
    expect(problemsOf(m)).toMatch(/[Oo]pening/);
  });

  it('flags endpoints that do not follow the endpoints rule', () => {
    const m = fresh();
    m.end = m.end - 1;
    expect(problemsOf(m)).toMatch(/end/);
  });

  it('flags a wrong solution path', () => {
    const wrongStart = fresh();
    wrongStart.solutionPath = wrongStart.solutionPath.slice(1);
    expect(problemsOf(wrongStart)).toMatch(/start/);

    const wrongEnd = fresh();
    wrongEnd.solutionPath = wrongEnd.solutionPath.slice(0, -1);
    expect(problemsOf(wrongEnd)).toMatch(/end/);

    const jump = fresh();
    jump.solutionPath = [jump.start, jump.end];
    expect(problemsOf(jump)).toMatch(/[Ss]olution.*(not adjacent|wall)/);

    const revisit = fresh();
    const p = revisit.solutionPath;
    revisit.solutionPath = [p[0], p[1], ...p];
    expect(problemsOf(revisit)).toMatch(/revisits/);
  });

  it('flags metrics that differ from a fresh measurement', () => {
    const m = fresh();
    m.metrics = { ...m.metrics, deadEnds: m.metrics.deadEnds + 1 };
    expect(problemsOf(m)).toMatch(/metrics/);
  });

  it('flags malformed data without throwing', () => {
    const short = fresh();
    short.cells = short.cells.slice(1);
    expect(problemsOf(short)).toMatch(/cells/);

    const badBits = fresh();
    badBits.cells[0] = 16;
    expect(problemsOf(badBits)).toMatch(/cell 0/);

    const badSize = fresh();
    badSize.cols = 0;
    expect(verifyMaze(badSize).ok).toBe(false);
  });
});
