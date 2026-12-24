import type { GazeSettings, Mood, ReactionName, Stance } from '../avatar/avatar.types';
import layout from './studio.layout.json';

/**
 * Every setting for the Hero's studio, except the labels on the props, which are in
 * annotations.config.ts. The camera and the prop positions come from studio.layout.json,
 * which tools/blender/build_studio.py writes, so the models, the live camera and the
 * links over the props always agree.
 */
export const STUDIO_MODEL_URL = '/studio/rith-studio.glb';
export const STUDIO_MOTION_URL = '/studio/rith-studio-animations.glb';
export const STUDIO_FALLBACK = { src: '/studio/rith-studio-fallback.webp', width: 2880, height: 1440 } as const;

export const FRAME = { width: layout.frame[0], height: layout.frame[1] } as const;
export const CAMERA = {
  fov: layout.camera.fov,
  position: layout.camera.position as [number, number, number],
  target: layout.camera.target as [number, number, number],
};

/** A rectangle in the reference frame, in pixels: x, y, width, height. */
export type FrameRect = readonly [number, number, number, number];
export const PARTS = layout.parts as unknown as Record<keyof typeof layout.parts, FrameRect>;

/**
 * Where the avatar can be pressed. This lies over the links, so the head wins over the
 * screen behind it. The chair and desk around it are pressable too, under the links.
 */
export const AVATAR_AREA: Record<'seated' | 'standing', FrameRect> = {
  seated: [1245, 562, 205, 640],
  standing: [925, 545, 315, 685],
};

/** How much of a smile stays on the face while standing, from 0 to 1. */
export const STAND_FACE = 0.3;

/** How the avatar carries itself while it stands about, added to Idle. Radians. */
export const STANCE = {
  /** Tips the head up to meet the raised camera. Matches GREET_LIFT in config.py. */
  lift: 0.17,
  /** Weight on one side, arms closer in and a little bent, and a slight tilt of the head. */
  chestRoll: 0.03,
  shoulderDrop: 0.035,
  armIn: [0.07, 0.045],
  elbow: [0.16, 0.09],
  headRoll: 0.045,
} as const satisfies Stance & { lift: number };

/** Where the hello has got to. `working` is the desk, and `resting` is anything with a face of its own. */
export type GreetingStage =
  | 'working'
  | 'resting'
  | 'glance'
  | 'notice'
  | 'pushBack'
  | 'stand'
  | 'approach'
  | 'eyeContact'
  | 'wave'
  | 'afterWave'
  | 'idle';

/** The beats around the wave, in seconds. The clips keep their own length. */
export const GREETING = {
  /** Eye contact before the hand moves, counted from the moment the eyes arrive. */
  eyeContactDuration: 0.3,
  /** Eye contact after the hand is down. */
  postWaveEyeContactDuration: 0.6,
  /** How long the pointer takes to win back the avatar's attention. */
  pointerTrackingResumeDuration: 0.8,
  /** How far off the camera the eyes may be, in degrees, and how long to wait for them. */
  alignmentTolerance: 3,
  alignmentTimeout: 0.8,
  /** The last part of the walk turns the body to the camera, from this share of the clip on. */
  turn: { clip: 'WalkForward', from: 0.45 },
} as const;

/** Looking into the raised camera. Degrees, on top of whatever the clip does. */
export const GAZE = {
  limits: {
    torso: { yaw: 10 },
    neck: { yaw: 10, pitch: 8 },
    head: { yaw: 25, pitch: 15 },
    eyes: { yaw: 18, pitch: 12 },
  },
  share: { torso: 0.2, neck: 0.3, neckPitch: 0.35 },
  speed: 6,
  giveUp: { head: [22, 45], eyes: [55, 85] },
  /** Measured on the model. The irises also point 3.8° outwards, which stays: without it the eyes look crossed. */
  irisUp: 3.9,
  /**
   * The palm faces the camera by leaning the forearm back a little and bending the wrist.
   * The fingers straighten too: they are modelled with a curl, and from this high up a
   * curled hand looks as if it waves at someone lower down. `raise` lifts the hand, and
   * `out` keeps it clear of the hair.
   */
  palm: { roll: 24, lean: 24, leanShare: 0.45, wrist: 36, raise: 14, out: 11, open: [7, 13, 9], speed: 18 },
} as const satisfies GazeSettings;

/** When the palm turns, in seconds of the wave clip: in while the arm rises, out while it drops. */
export const PALM_TURN = { in: [0.32, 0.62], out: [2.45, 2.8] } as const;

const NOTICE: Mood = { smile: 0.1, browRaise: 0.25, mouthOpen: 0.08 };

/** What each stage asks of the head, the eyes and the face. Without a mood, the clip's own face plays. */
export const STAGES: Record<GreetingStage, { head: number; eyes: number; mood?: Mood }> = {
  working: { head: 0, eyes: 0, mood: { smile: 0.05, browRaise: 0, mouthOpen: 0 } },
  resting: { head: 0, eyes: 0 },
  glance: { head: 0, eyes: 1 },
  notice: { head: 0, eyes: 1, mood: NOTICE },
  pushBack: { head: 0, eyes: 1, mood: NOTICE },
  stand: { head: 0, eyes: 1, mood: NOTICE },
  approach: { head: 1, eyes: 1, mood: NOTICE },
  eyeContact: { head: 1, eyes: 1, mood: { smile: 0.35, browRaise: 0.15, mouthOpen: 0.02 } },
  wave: { head: 1, eyes: 1, mood: { smile: 0.5, browRaise: 0.1, mouthOpen: 0.05 } },
  afterWave: { head: 1, eyes: 1, mood: { smile: 0.3, browRaise: 0.05, mouthOpen: 0 } },
  idle: { head: 1, eyes: 1 },
};
/** How much of a clip's own expression stays under a stage's mood, and how quickly moods change. */
export const MOOD = { authored: 0.15, speed: 8 } as const;
/** Desk clips that take the working mood. The others yawn, doze or startle. */
export const CALM_CLIPS: ReadonlySet<string> = new Set(['SeatedTyping', 'SeatedIdle', 'SeatedMouseUse']);

export const TIMING = {
  /** Visible seconds before the avatar gets up by itself. */
  greetAfterMs: 4000,
  /** Blend between body clips, in seconds. */
  crossfade: 0.3,
  /** Resting the pointer on the avatar this long earns a glance. */
  hoverGlanceMs: 800,
  glanceHoldMs: 750,
  glanceCooldownMs: 12000,
  captionMs: 1500,
  /** Still for this long while seated, after the first greeting, and the avatar nods off. */
  sleepAfterMs: 45000,
  /** Gaps between the small variations at the desk. */
  variationMinMs: 9000,
  variationMaxMs: 16000,
  idleLoopMs: 5000,
  /** How long each project stays on the left screen. */
  screenMs: 9000,
  /** While standing, a look over at the desk once the pointer has been still for a bit. */
  deskGlanceMinMs: 4200,
  deskGlanceMaxMs: 6200,
  deskGlanceHoldMs: 1300,
} as const;

/** Where that look goes, in the same terms as the pointer: right, and a little down. */
export const DESK_GLANCE = { x: 0.92, y: -0.3 } as const;

/** What the avatar does between stretches of typing, in order. */
export const DESK_VARIATIONS = ['SeatedMouseUse', 'SeatedIdle', 'SeatedMouseUse', 'SeatedStretch'] as const;

/** Clicks on the standing avatar. The head scratch comes first here. */
export const STANDING_REACTIONS: ReactionName[] = ['brainLoading', 'thumbsUp', 'shrug'];

export const CAPTIONS = { greeting: 'Oh, hey!', thinking: 'Processing your existence...' } as const;

/** Small signs of life in the room. Each one comes and goes, and none runs with reduced motion. */
export const AMBIENT = {
  /** Seconds the steam rises, then rests. The size is in metres, and `lift` is the coffee's height in the mug. */
  steam: { on: 9, off: 11, opacity: { day: 0.24, night: 0.3 }, color: { day: '#ab9a8a', night: '#fff1de' }, size: [0.11, 0.2], lift: 0.066 },
  /** A breath of air through the plant: how far it leans in radians, how long, how often. */
  plant: { lean: 0.014, seconds: 5, every: 15 },
} as const;

/** Tiny camera movement with the mouse, in metres. Zero turns it off. */
export const PARALLAX = { x: 0.045, y: 0.025, speed: 2.5 } as const;

/**
 * Lights for this view only. The avatar keeps the site's tone mapping. The room's
 * materials skip it, so their colours stay as painted, and `roomGain` sets their level.
 */
export const LIGHTS = {
  roomGain: 1.52,
  /** Above this level the whites roll off instead of clipping, so the desk keeps its shading. */
  whiteKnee: 0.58,
  day: {
    ambient: { color: '#fff6ea', intensity: 0.86 },
    key: { color: '#fff1dd', intensity: 1.5 },
    fill: { color: '#e9f0ff', intensity: 0.35 },
    environment: 0.3,
    lamp: 0,
    screens: 0,
    backdrop: 0,
  },
  night: {
    ambient: { color: '#b9b4cf', intensity: 0.62 },
    key: { color: '#a9b4e6', intensity: 0.5 },
    fill: { color: '#ffd2a1', intensity: 0.34 },
    environment: 0.14,
    lamp: 2.6,
    screens: 0.5,
    backdrop: 0.95,
    /** The dark starts below the site header, so the header stays readable. */
    header: { clearPx: 58, fadePx: 110 },
    /** The middle and the reach of the dark, in stage widths and heights: beside the text, and under it. */
    beside: { center: [0.72, 0.5], radius: [0.46, 0.78] },
    stacked: { center: [0.5, 0.5], radius: [0.78, 0.62] },
  },
  keyPosition: [0.9, 2.6, -1.6] as const,
  fillPosition: [-2.2, 1.4, -0.6] as const,
  /** The glow of both screens, just in front of them. */
  screenPosition: [0.12, 1.0, 0.1] as const,
  lampColor: '#ffb066',
  screenColor: '#a9c6ff',
  /** How quickly day turns to night. */
  speed: 3.2,
} as const;

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** How dense the night's backdrop is at a point of the stage, from 0 to 1. The same sums as its shader. */
export function backdropAt(x: number, y: number, height: number, stacked: boolean) {
  const { header, ...place } = LIGHTS.night;
  const { center, radius } = stacked ? place.stacked : place.beside;
  const d = Math.hypot((x - center[0]) / radius[0], (y - center[1]) / radius[1]);
  const clear = stacked ? 0 : header.clearPx / height;
  return (1 - smooth(0.42, 1, d)) * smooth(clear, clear + header.fadePx / height, y);
}

/** Real-time shadows are for screens wider than this. Narrower ones keep the baked ones. */
export const SHADOWS = {
  minWidthPx: 900,
  mapSize: 1024,
  softness: 3.5,
  opacity: 0.62,
  /** Darkens the colour of the baked shadows. */
  bakedTint: 0.3,
  /** Painted under the shoes on every screen. Sizes in metres. */
  feet: { color: '#150e09', sole: { size: [0.21, 0.38], opacity: 0.85 }, pool: { size: [0.66, 0.6], opacity: 0.4 } },
} as const;

/** How bright the code screen stays while the avatar sleeps, from 0 to 1. */
export const SLEEPING_SCREEN = 0.22;

/** Shown in turn on the left screen. PhumiYerng is already in the model. */
export const SCREEN_IMAGES = ['mlmupc-hrm', 'modula-pos', 'melodia', 'frostguard', 'phumiyerng'].map(
  (id) => `/studio/screens/${id}.webp`,
);
