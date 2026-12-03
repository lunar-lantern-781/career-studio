import type { SceneNode } from "./course";

/** Where things go in a step's picture. Pure arithmetic, so it can be tested without drawing anything. */
export const WIDTH = 880;
export const HEIGHT = 380;
export const NODE = { w: 128, h: 50 };
/** The most room between two columns. With few columns they sit this far apart in the middle; with more they close up to fit. */
const MAX_COLUMN_GAP = 260;
const MARGIN = 84;
const ROW_GAP = 76;
/** How far the picture may zoom in on a few boxes; past this they would look oversized. */
export const MAX_ZOOM = 1.25;
const PADDING = 46;

export type Box = [x: number, y: number, w: number, h: number];

/**
 * The part of the canvas to show: just what the boxes occupy, with room around them, in the frame's own
 * proportions. A picture with two boxes is shown close up; as steps add more, the view draws back to take
 * them in, and everything gets smaller. Positions on the canvas never change, so a box stays where it was.
 */
export function fit(points: { x: number; y: number }[]): Box {
  if (points.length === 0) return [0, 0, WIDTH, HEIGHT];
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [left, right] = [Math.min(...xs) - NODE.w / 2 - PADDING, Math.max(...xs) + NODE.w / 2 + PADDING];
  const [top, bottom] = [Math.min(...ys) - NODE.h / 2 - PADDING, Math.max(...ys) + NODE.h / 2 + PADDING];
  const aspect = WIDTH / HEIGHT;
  let w = Math.max(right - left, (bottom - top) * aspect, WIDTH / MAX_ZOOM);
  w = Math.min(w, WIDTH);
  const h = w / aspect;
  const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v));
  return [clamp((left + right) / 2 - w / 2, WIDTH - w), clamp((top + bottom) / 2 - h / 2, HEIGHT - h), w, h];
}

/**
 * Where each thing sits. Only the columns in use take up room: they are spread evenly about the middle, so two
 * columns are not left huddled at one side of an empty canvas. Things in a column are stacked around the middle.
 */
export function layout(nodes: SceneNode[]): Map<string, { x: number; y: number }> {
  const at = new Map<string, { x: number; y: number }>();
  const used = [...new Set(nodes.map((n) => n.col))].sort((a, b) => a - b);
  const gap = used.length > 1 ? Math.min(MAX_COLUMN_GAP, (WIDTH - 2 * MARGIN) / (used.length - 1)) : 0;
  const first = WIDTH / 2 - (gap * (used.length - 1)) / 2;
  used.forEach((col, index) => {
    const inColumn = nodes.filter((n) => n.col === col);
    inColumn.forEach((n, i) => at.set(n.id, { x: first + index * gap, y: HEIGHT / 2 + (i - (inColumn.length - 1) / 2) * ROW_GAP }));
  });
  return at;
}

/** A line from the edge of one box to the edge of the other. */
export function edge(from: { x: number; y: number }, to: { x: number; y: number }) {
  if (Math.abs(to.x - from.x) < 1) {
    const down = to.y > from.y ? 1 : -1;
    return { x1: from.x, y1: from.y + (down * NODE.h) / 2, x2: to.x, y2: to.y - (down * NODE.h) / 2 - down * 6 };
  }
  const right = to.x > from.x ? 1 : -1;
  return { x1: from.x + (right * NODE.w) / 2, y1: from.y, x2: to.x - (right * NODE.w) / 2 - right * 7, y2: to.y };
}

