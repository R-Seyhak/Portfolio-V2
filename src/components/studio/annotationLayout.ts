import { SPACING } from './annotations.config';
import type { Place } from './annotations.config';

/** Finds room for a label. Plain geometry in stage pixels: no DOM, and no 3D. */

export interface Point {
  x: number;
  y: number;
}
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** A convex outline. */
export type Shape = readonly Point[];

export interface Surroundings {
  bounds: Box;
  /** The page's own text and links. A label too close to them reads as part of the sentence. */
  text: readonly Shape[];
  /** Everything in the room that a label keeps off. */
  solid: readonly Shape[];
  /** Flat, quiet things that a label may lie on when nothing else is free. */
  surfaces: readonly Shape[];
  /** What the line keeps off: the text, and anything with a picture or a face on it. */
  uncrossed: readonly Shape[];
  /** Other things in the room, which the line goes around. */
  avoided: readonly Shape[];
}

/** One way to set the text, with its measured size. `baseline` is that of the line nearest the anchor. */
export interface Setting {
  text: string;
  width: number;
  height: number;
  firstBaseline: number;
  lastBaseline: number;
}

export interface Fit {
  text: string;
  box: Box;
  /** The free end of the line, or null when the label stands without one. */
  end: Point | null;
  /** Which way the text runs from there. */
  side: 'left' | 'right';
}

export const boxShape = ({ left, top, right, bottom }: Box): Shape => [
  { x: left, y: top },
  { x: right, y: top },
  { x: right, y: bottom },
  { x: left, y: bottom },
];

const span = (shape: Shape, x: number, y: number) => {
  let min = Infinity;
  let max = -Infinity;
  for (const point of shape) {
    const at = point.x * x + point.y * y;
    if (at < min) min = at;
    if (at > max) max = at;
  }
  return [min, max] as const;
};

/** The box around each outline. A search asks for the same few thousands of times. */
const extents = new WeakMap<Shape, Box>();
function extentOf(shape: Shape) {
  let box = extents.get(shape);
  if (!box) {
    const [left, right] = span(shape, 1, 0);
    const [top, bottom] = span(shape, 0, 1);
    box = { left, top, right, bottom };
    extents.set(shape, box);
  }
  return box;
}

/** Whether a box, grown by `room` at the sides and `above` at the top and bottom, touches a convex outline. */
export function touches(box: Box, shape: Shape, room = 0, above = room) {
  const [left, top, right, bottom] = [box.left - room, box.top - above, box.right + room, box.bottom + above];
  const reach = extentOf(shape);
  if (reach.right < left || reach.left > right || reach.bottom < top || reach.top > bottom) return false;
  const corners = boxShape({ left, top, right, bottom });
  // Separating axes: one side of the outline with the whole box beyond it is enough.
  for (let i = 0; i < shape.length; i++) {
    const a = shape[i];
    const b = shape[(i + 1) % shape.length];
    const [nx, ny] = [b.y - a.y, a.x - b.x];
    const [low, high] = span(shape, nx, ny);
    const [from, to] = span(corners, nx, ny);
    if (high < from || low > to) return false;
  }
  return true;
}

const around = ({ x, y }: Point): Box => ({ left: x, right: x, top: y, bottom: y });

/** The control points of the line. It leaves the dot upright and arrives level with the text. */
export function curve(from: Point, end: Point, side: 'left' | 'right') {
  const [dx, dy] = [end.x - from.x, end.y - from.y];
  const along = side === 'left' ? -1 : 1;
  const reach = Math.min(70, Math.max(14, Math.abs(dx) * 0.62));
  // Level with the dot, it would be a straight line, so it bows up a little.
  const bow = Math.max(0, 20 - Math.abs(dy)) * 0.7;
  return [
    { x: from.x + dx * 0.12, y: from.y + dy * 0.62 - bow },
    { x: end.x - along * reach, y: end.y - bow * 0.35 },
  ] as const;
}

export function curvePath(from: Point, end: Point, side: 'left' | 'right') {
  const [a, b] = curve(from, end, side);
  const n = (value: number) => value.toFixed(2);
  return `M${n(from.x)} ${n(from.y)}C${n(a.x)} ${n(a.y)} ${n(b.x)} ${n(b.y)} ${n(end.x)} ${n(end.y)}`;
}

function pointsOn(from: Point, end: Point, side: 'left' | 'right') {
  const [a, b] = curve(from, end, side);
  const points: Point[] = [];
  for (let i = 1; i <= 18; i++) {
    const t = i / 18;
    const u = 1 - t;
    const [p, q, r, s] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    points.push({ x: p * from.x + q * a.x + r * b.x + s * end.x, y: p * from.y + q * a.y + r * b.y + s * end.y });
  }
  return points;
}

/** Small steps to either side of a place, nearest first. */
const NUDGES = (() => {
  const steps: Point[] = [];
  for (let x = -80; x <= 80; x += 8) for (let y = -80; y <= 80; y += 8) steps.push({ x, y });
  return steps.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
})();
const LENGTHS = [1, 0.8, 0.6];

function placed(setting: Setting, end: Point, side: 'left' | 'right', above: boolean, gap: number): Box {
  const top = end.y - (above ? setting.lastBaseline : setting.firstBaseline);
  const left = side === 'left' ? end.x - gap - setting.width : end.x + gap;
  return { left, top, right: left + setting.width, bottom: top + setting.height };
}

const inside = (box: Box, bounds: Box) =>
  box.left >= bounds.left && box.right <= bounds.right && box.top >= bounds.top && box.bottom <= bounds.bottom;

/** Whether a label that is already up can stay where it is. */
export function stillFits(fit: Fit, from: Point, { bounds, text, solid, uncrossed }: Surroundings) {
  if (!inside(fit.box, bounds) || [...text, ...solid].some((shape) => touches(fit.box, shape, SPACING.tight))) return false;
  const { end, side } = fit;
  return !end || !pointsOn(from, end, side).some((point) => uncrossed.some((shape) => touches(around(point), shape)));
}

/**
 * The first place where everything is clear: the preferred place, then its neighbours, a
 * shorter line and the alternatives, for each way of setting the text. After that it
 * accepts less room around the text, then a flat surface behind it, and at last no line.
 */
export function findPlace(
  from: Point,
  places: readonly Place[],
  settings: readonly Setting[],
  around_: Surroundings,
  /** 1 for the picture's usual size on a laptop. Offsets grow and shrink with it. */
  scale: number,
): Fit | null {
  const { bounds, text, solid, surfaces, uncrossed, avoided } = around_;
  const free = (box: Box, room: number, flat: boolean) =>
    inside(box, bounds) &&
    !text.some((shape) => touches(box, shape, SPACING.text.beside, SPACING.text.below)) &&
    !solid.some((shape) => touches(box, shape, room)) &&
    (flat || !surfaces.some((shape) => touches(box, shape, room - SPACING.tight)));

  const search = (room: number, flat: boolean): Fit | null => {
    for (const setting of settings) {
      for (const place of places) {
        for (const length of LENGTHS) {
          for (const nudge of NUDGES) {
            const [dx, dy] = [place.x * scale * length + nudge.x, place.y * scale * length + nudge.y];
            // The text runs on the way the line was going.
            const side = place.x < 0 ? 'left' : 'right';
            if ((side === 'left' ? -dx : dx) < 14 || Math.hypot(dx, dy) < 30) continue;
            const end = { x: from.x + dx, y: from.y + dy };
            const box = placed(setting, end, side, dy < 0, SPACING.gap);
            if (!free(box, room, flat)) continue;
            const points = pointsOn(from, end, side);
            const crosses = (shapes: readonly Shape[]) =>
              points.some((point) => shapes.some((shape) => touches(around(point), shape, SPACING.line)));
            if (crosses(uncrossed) || crosses(avoided)) continue;
            return { text: setting.text, box, end, side };
          }
        }
      }
    }
    return null;
  };

  const { clearance, tight } = SPACING;
  const withLine = search(clearance, false) ?? search(tight, false) ?? search(tight, true);
  if (withLine) return withLine;

  // No room for a line anywhere, so the text goes as near as it can.
  let nearest: { fit: Fit; distance: number } | null = null;
  for (const setting of settings) {
    for (let x = bounds.left; x + setting.width <= bounds.right; x += 8) {
      for (let y = bounds.top; y + setting.height <= bounds.bottom; y += 8) {
        const box = { left: x, top: y, right: x + setting.width, bottom: y + setting.height };
        const distance = Math.hypot(
          Math.max(box.left - from.x, 0, from.x - box.right),
          Math.max(box.top - from.y, 0, from.y - box.bottom),
        );
        if (nearest && distance >= nearest.distance) continue;
        if (free(box, tight, true)) {
          nearest = { fit: { text: setting.text, box, end: null, side: box.right < from.x ? 'left' : 'right' }, distance };
        }
      }
    }
  }
  return nearest?.fit ?? null;
}
