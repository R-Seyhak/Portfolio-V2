import type { ArmGoal, GazeSettings, GestureName, Stance } from '../avatar/avatar.types';

/**
 * The small avatar that sits by the photograph in About, on a chair it brings along. It is a
 * copy of the site's own avatar in the suit from the photograph, and the chair is a copy of
 * the one in the hero's studio. tools/blender/build_suit.py makes the suit.
 */
export const SUIT = { parts: '/models/rith-suit.glb', texture: '/models/rith-suit.webp' } as const;
/** Shown where there is no WebGL. */
export const PERCH_STILL = { src: '/photos/rith-perch.webp', width: 760, height: 691 } as const;

/**
 * What the View shows, in metres around the origin: a point on the print's lower edge, right
 * above the chair. globals.css sizes the box from the same numbers (.ab-perch).
 */
export const FRAME = { left: 0.86, right: 0.9, bottom: 0.5, top: 1.1 } as const;
/** From that point to the print's bottom right corner, in metres. Also in globals.css. */
export const CORNER = { x: 0.2, y: 0.011 } as const;
/** The print's tilt, in degrees. Also in globals.css (--ab-tilt). */
export const TILT = -3.2;
export const CAMERA = { fov: 15, pitch: 9 } as const;
/** The ground, and how far back the photograph stands. Whatever is further back is hidden by it. */
export const GROUND = -0.372;
export const PRINT_AT = -0.07;

/** How the figure sits. Lengths are in metres and angles in radians, in the model's axes. */
export const SEAT = {
  /** Turned towards the text. */
  yaw: 0.4,
  lean: 0.07,
  /** How far the hips go down from standing, and how far behind the chair's column they are. */
  sink: 0.17,
  depth: 0.015,
  /** Where the feet stand, from the chair's column. Left, then right. */
  feet: [
    { side: 0.092, ahead: 0.185, turn: 0.14 },
    { side: -0.096, ahead: 0.15, turn: -0.17 },
  ],
} as const;

/** The studio's chair, in the light of this section. */
export const CHAIR = {
  looks: {
    ChairShell: { color: '#e6dccb', roughness: 0.62 },
    ChairCushion: { color: '#7f98b4', roughness: 0.95 },
    ChairColumn: { color: '#a9adb5', roughness: 0.42, metalness: 0.35 },
    ChairArm_1: { color: '#a9adb5', roughness: 0.42, metalness: 0.35 },
    ChairCaster_1: { color: '#3b3d48', roughness: 0.6 },
  },
  /** The top of the backrest, from the column: where a hand holds it. */
  grip: { height: 0.643, back: 0.175 },
} as const;

/** Hands on the lap, one further forward than the other. */
export const HANDS = {
  left: {
    wrist: [0.135, 0.592, 0.175],
    elbow: [0.75, -0.45, -0.45],
    fingers: [-0.3, -0.42, 0.86],
    back: [0.18, 0.9, 0.42],
    curl: 0.24,
  },
  right: {
    wrist: [-0.15, 0.6, 0.145],
    elbow: [-0.75, -0.45, -0.45],
    fingers: [0.34, -0.42, 0.84],
    back: [-0.18, 0.9, 0.42],
    curl: 0.3,
  },
} as const satisfies Record<'left' | 'right', ArmGoal>;

/** The hello from behind the print: its left hand up beside its head, palm to the visitor. */
export const WAVE = {
  arm: {
    wrist: [0.37, 1.09, 0.1],
    elbow: [0.7, -0.7, -0.15],
    fingers: [0.02, 1, 0.02],
    back: [-0.1, 0.05, -1],
    curl: -0.2,
  },
  /** How far the hand goes each way, how much it tips over, and how fast. */
  sway: 0.05,
  tip: 0.38,
  speed: 14,
  smile: 1,
  open: 0.4,
} as const satisfies { arm: ArmGoal; sway: number; tip: number; speed: number; smile: number; open: number };

/** Eye contact, within comfortable limits. Degrees, as in the studio. */
export const GAZE: GazeSettings = {
  limits: {
    torso: { yaw: 0 },
    neck: { yaw: 10, pitch: 6 },
    head: { yaw: 26, pitch: 12 },
    eyes: { yaw: 18, pitch: 12 },
  },
  share: { torso: 0, neck: 0.3, neckPitch: 0.35 },
  speed: 5,
  giveUp: { head: [50, 75], eyes: [60, 85] },
  irisUp: 3.9,
  palm: { roll: 0, lean: 0, leanShare: 0, wrist: 0, raise: 0, out: 0, open: [0, 0, 0], speed: 1 },
};
export const STANCE: Stance = { chestRoll: 0, shoulderDrop: 0, armIn: [0, 0], elbow: [0, 0], headRoll: 0 };

/**
 * The way in. It drops down behind the print, so its shoes show underneath, and steps to the
 * edge to smile and wave. Then it gets its chair, pulls it out by the backrest and round to the front, swings it
 * into place behind itself, and sits down. Times in seconds, lengths in metres.
 */
export const ENTRANCE = {
  drop: { height: 0.42, to: 0.32 },
  /**
   * Two small steps sideways, then a little of everything: weight on the outer foot, a slight
   * lean, a bend through the spine, and the head tipped back towards level.
   */
  peek: { from: 0.42, held: [0.86, 2.0], to: 2.4, step: 0.23, lift: 0.03, shift: 0.045, turn: -0.22, lean: -0.07, bend: -0.17, head: 0.09 },
  wave: { from: 0.66, up: 0.98, held: 1.84, to: 2.14 },
  /** The chair lands next to it, still out of sight but for its wheels. */
  chair: { from: 2.12, to: 2.4, bounce: 0.022 },
  walk: { from: 2.56, to: 4.76 },
  turn: { from: 4.66, to: 5.26 },
  sit: { from: 5.14, to: 5.68 },
  /** The walk, from the chair's final place: to the right, and towards the visitor. */
  path: [
    [-0.17, -0.4],
    [0.24, -0.4],
    [0.51, -0.27],
    [0.53, 0.02],
    [0.38, 0.2],
    [0.08, 0.185],
  ],
  /** The chair's column follows this far behind, and ends up this far behind to sit on. */
  tow: 0.4,
  gait: { step: 0.17, lift: 0.042, width: 0.066, crouch: 0.006, bob: 0.016, arms: 0.55, elbows: 0.4, lean: 0.07 },
  shadow: { figure: 0.24, chair: 0.3 },
  /** After it sits: a small dip, and the chair rolls back a little. */
  dip: 0.014,
  roll: 0.03,
} as const;
/** The photograph is uncovered first. */
export const ARRIVE_AFTER_MS = 950;

/** How long each small habit takes, and how often it is picked. One runs at a time. */
export const HABITS = {
  tap: { seconds: [2, 3.2], weight: 2 },
  visitor: { seconds: [2.2, 3.4], weight: 3 },
  photo: { seconds: [2.2, 3], weight: 2 },
  around: { seconds: [4.2, 5.4], weight: 3 },
  shift: { seconds: [1.5, 1.5], weight: 1.5 },
} as const;
export type Habit = keyof typeof HABITS;
/** Quiet seconds between two habits. */
export const REST = [1.6, 4.6] as const;

/** Where it looks, in radians from straight ahead: to the text's side, and up. */
export const LOOK = {
  ahead: [-0.12, -0.05],
  photo: [-0.85, 0.15],
  headline: [0.5, 0.19],
  feet: [-0.12, -0.32],
  around: [
    [0.52, 0.05],
    [-0.5, 0.1],
  ],
} as const;

/**
 * How it gets there. The eyes jump first, the head follows and takes most of the way, and the
 * eyes come back to the middle as it arrives. The shoulders and the chair stay where they are.
 */
export const GLANCE = {
  /** The head's part of the way, and the neck's part of that. */
  head: 0.72,
  neck: 0.36,
  /** Higher is quicker. */
  headSpeed: 7.5,
  eyeSpeed: 32,
  /** How far the eyes turn in the head: sideways, and up or down. */
  eyes: [0.28, 0.16],
  /** Every so often the eyes move on a little by themselves. */
  flick: { every: [0.8, 2.4], reach: [0.07, 0.035] },
  /** A turn this large comes with a blink. */
  blink: { from: 0.35, seconds: 0.18 },
} as const;

/**
 * Said when it is pressed, each with something to do. Never the same one twice in a row.
 * Two short rows each, so the slip of paper fits its text and stays off the portrait's face.
 */
export const LINES: readonly { rows: readonly [string, string]; does: GestureName | 'fret' }[] = [
  { rows: ['Yes, that’s', 'supposed to be me.'], does: 'thumbsUp' },
  { rows: ['He calls it a feature.', 'I call it a bug.'], does: 'shrug' },
  { rows: ['Don’t ask about the', 'unfinished projects.'], does: 'fret' },
  { rows: ['Please hire him.', 'I need a better GPU.'], does: 'proud' },
  { rows: ['This section took longer', 'than the backend.'], does: 'checkWatch' },
  { rows: ['I was promised a better', 'animation budget.'], does: 'shrug' },
  { rows: ['Just one more', 'feature, he said.'], does: 'brainLoading' },
  { rows: ['I look taller in', 'the hero section.'], does: 'lookAround' },
];
export const LINE_MS = 3800;
