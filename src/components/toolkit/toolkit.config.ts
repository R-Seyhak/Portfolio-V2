import scene from './toolkit.scene.json';
import type { CategoryId } from './toolkit.data';

/** Camera framing, object poses, callouts and timing for the whole section. */

export interface View {
  model: string;
  /** Metres in sight, from top to bottom. */
  height: number;
  target: [number, number, number];
  /** Degrees above the horizon. */
  elevation: number;
}

export const FOV = scene.fov;
export const ASPECT = scene.aspect;
export const VIEWS = scene.views as unknown as Record<CategoryId, View>;

export const modelUrl = (id: CategoryId) => `/toolkit/${VIEWS[id].model}.glb`;
export const stillUrl = (id: CategoryId) => `/toolkit/stills/${VIEWS[id].model}.webp`;

/** Milliseconds. One object leaves before the next arrives, which takes 780 in all. */
export const SWITCH = { out: 300, in: 480, shrink: 0.07, slide: 0.05 } as const;
/** How far each object turns on its way in and out. The phone and the keyboard also turn by themselves. */
export const TURN: Record<CategoryId, number> = { frontend: 44, backend: 40, mobile: 24, data: 40, tools: 12 };
export const SWITCH_REDUCED = { out: 110, in: 160 } as const;

/** How long each signature action takes. It starts once the object is this far in. */
export const ACTION = {
  startsAt: 0.35,
  out: 270,
  in: { frontend: 850, backend: 1150, mobile: 950, data: 850, tools: 1050 } satisfies Record<CategoryId, number>,
} as const;

/** The object leans towards the pointer. Degrees, and how quickly it follows: 90% there after about 200 ms. */
export const TILT = { yaw: 6, pitch: 4, speed: 11.5 } as const;

/** How quickly single parts answer to a hover, a press or a choice. */
export const PART_SPEED = 13;

export const HOVER = {
  /** The callout waits this long before it changes, so passing over parts and the gaps between them is quiet. */
  calloutMs: 120,
} as const;

/** Where a callout's words sit in the stage. */
export interface CalloutPlace {
  /** Where they start, or end, as a share of the width. `beside` keeps them next to what they point at. */
  x: number | 'beside';
  /** Their middle, as a share of the height. With `above`, that far over what they point at. */
  y: number;
  above?: boolean;
  /** Which way the words run from the line. */
  side: 'left' | 'right';
}
export const CALLOUT_PLACES: Record<CategoryId, { wide: CalloutPlace; narrow: CalloutPlace }> = {
  frontend: { wide: { x: 0.75, y: 0.875, side: 'right' }, narrow: { x: 0.62, y: 0.955, side: 'left' } },
  backend: { wide: { x: 0.7, y: 0.1, side: 'right' }, narrow: { x: 0.56, y: 0.05, side: 'left' } },
  mobile: { wide: { x: 0.75, y: 0.15, side: 'right' }, narrow: { x: 0.7, y: 0.1, side: 'right' } },
  data: { wide: { x: 0.795, y: 0.12, above: true, side: 'right' }, narrow: { x: 0.755, y: 0.13, above: true, side: 'right' } },
  tools: { wide: { x: 0.7, y: 0.11, side: 'right' }, narrow: { x: 'beside', y: 0.08, side: 'right' } },
};

/** The studio's daylight, turned to face these objects. Distances are in views, so it fits every size. */
export const LIGHTS = {
  gain: 1.52,
  ambient: { color: '#fff6ea', intensity: 0.86 },
  key: { color: '#fff1dd', intensity: 1.5, from: [-0.9, 2.6, 1.6] },
  fill: { color: '#e9f0ff', intensity: 0.35, from: [2.2, 1.4, 0.6] },
  environment: 0.3,
  shadow: { minWidthPx: 900, mapSize: 1024, softness: 3.5, opacity: 0.55 },
} as const;
