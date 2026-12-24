import type { MutableRefObject } from 'react';
import type { AnimationClip, Vector3 } from 'three';

export type OneShotClip = 'GreetingWave' | 'HeadTilt' | 'HappyReaction';

export type MorphName =
  | 'smile'
  | 'mouthOpen'
  | 'browRaise'
  | 'blinkLeft'
  | 'blinkRight'
  | 'blinkBoth';

/** The avatar's interaction state. Only one runs at a time. */
export type AvatarMode =
  | 'idle'
  | 'wave'
  | 'thumbsUp'
  | 'shrug'
  | 'brainLoading'
  | 'lookAround'
  | 'checkWatch'
  | 'fallingAsleep'
  | 'sleeping'
  | 'wakingUp';

/** A procedural performance layered over the body clips. The wave is a body clip. */
export type GestureName = Exclude<AvatarMode, 'idle' | 'wave'> | 'proud';

/** What a click can trigger, in the order the clicks cycle through them. */
export type ReactionName = 'thumbsUp' | 'shrug' | 'brainLoading' | 'wave';

/** Where the head sits inside the stage, from 0 to 1 on each axis. */
export interface HeadAnchor {
  x: number;
  right: number;
  top: number;
}

export interface EnterOptions {
  loop?: boolean;
  /** Seconds to blend from the current pose. */
  fade?: number;
  onDone?: () => void;
}

/** What the current body clip is doing, right after the mixer has run. */
export interface BodyState {
  clip: string;
  time: number;
  /** How far the blend into this clip has come, from 0 to 1. */
  blend: number;
}

export interface FaceState {
  smile: number;
  browRaise: number;
  mouthOpen: number;
  /** 0 is open, 1 is closed. */
  lids: number;
  /** How much the head and eyes may follow the pointer, from 0 to 1. */
  look: number;
  /** Tips the head up towards a raised camera, in radians. */
  lift: number;
  /** How much of the relaxed stance is on top of Idle, from 0 to 1. */
  relax: number;
  /** How firmly the head, the eyes and the waving palm are held on the camera, from 0 to 1. */
  aim: { head: number; eyes: number; palm: number };
  /** An expression to blend towards, and how much of it replaces the clip's own. */
  mood: Mood & { share: number };
}

export interface Mood {
  smile: number;
  browRaise: number;
  mouthOpen: number;
}

/** How the avatar looks into the camera. Every limit is in degrees, on top of the clip's own pose. */
export interface GazeSettings {
  limits: {
    torso: { yaw: number };
    neck: { yaw: number; pitch: number };
    head: { yaw: number; pitch: number };
    eyes: { yaw: number; pitch: number };
  };
  /** What each part takes of the turn that's needed. The head takes the rest, up to its limit. */
  share: { torso: number; neck: number; neckPitch: number };
  /** How quickly the head settles on the camera. Higher is quicker. */
  speed: number;
  /**
   * Between these angles off to the side each one stops trying. The eyes reach for the
   * camera first, and the head joins once the body has nearly turned.
   */
  giveUp: { head: readonly [number, number]; eyes: readonly [number, number] };
  /** How far above straight ahead the irises are painted. */
  irisUp: number;
  palm: {
    /** Joint limits for bringing the palm round and up. */
    roll: number;
    lean: number;
    leanShare: number;
    wrist: number;
    /** How far the elbow comes up, and how far the forearm then tips out, away from the face. */
    raise: number;
    out: number;
    /** How far each finger joint straightens, from the knuckle out. */
    open: readonly [number, number, number];
    speed: number;
  };
}

export interface HoldOptions {
  /** Seconds of steady eye contact, counted from the moment the eyes arrive. */
  seconds: number;
  /** How far off the camera still counts as eye contact, in degrees. */
  tolerance: number;
  /** Seconds to wait for that. After this, the closest comfortable gaze is held instead. */
  timeout: number;
}

export interface HoldResult {
  /** False if the eyes never got within the tolerance. */
  met: boolean;
  /** How far off they were when the hold began, in degrees. */
  error: number;
}

/** A relaxed stance, in radians. Pairs are the avatar's left, then right. */
export interface Stance {
  chestRoll: number;
  shoulderDrop: number;
  armIn: readonly [number, number];
  elbow: readonly [number, number];
  headRoll: number;
}

/**
 * Lets a scene give the avatar more body clips and move it around. Only the Hero's
 * studio uses this. Without it, the avatar behaves exactly as it does on its own.
 */
export interface BodyDirector {
  clips: AnimationClip[];
  /** The loop playing on the first frame, in place of Idle. */
  initialClip: string;
  /**
   * Runs after the mixer and before the expressions and the look, so the pose and the
   * travel always share a frame. `lens` is the camera's place in the world.
   */
  afterMixer: (body: BodyState, delta: number, lens: Vector3) => FaceState;
  stance: Stance;
  gaze: GazeSettings;
}

export interface RithAvatarHandle {
  /** Blends to any body clip, whatever is playing. Needs a director. */
  enter: (clip: string, options?: EnterOptions) => boolean;
  /** Holds eye contact with the camera, then calls back. Any new body clip drops it. */
  holdGaze: (options: HoldOptions, onDone: (result: HoldResult) => void) => void;
  /** Plays a body clip once. Returns false while another one-shot is still playing. */
  play: (clip: OneShotClip, onDone?: () => void) => boolean;
  /** Plays the eyelid clip over whatever the body is doing. */
  blink: () => void;
  /** Eases a held expression (0..1) on top of the current clip. */
  setMorph: (name: MorphName, value: number) => void;
  /** Eases the small head tilt used while the pointer rests on the avatar. */
  setHover: (hovering: boolean) => void;
  /** Starts a gesture. Returns false if a body clip is still playing. */
  perform: (gesture: GestureName, onDone?: () => void) => boolean;
  /** Eases out of the current gesture, back to the normal pose. */
  release: () => void;
  /** The head's position in the stage, for placing the effects around it. */
  headAnchor: () => HeadAnchor;
}

/** Where the character should look: x and y run from -1 to 1, up and right positive. */
export interface LookTarget {
  x: number;
  y: number;
  active: boolean;
}

export type LookTargetRef = MutableRefObject<LookTarget>;

/** Written by the drag handlers and read by the turntable every frame. */
export interface DragTarget {
  yaw: number;
  pitch: number;
  active: boolean;
  /** The rotation on screen right now, so a new drag can pick up mid-spring. */
  currentYaw: number;
}

export type DragTargetRef = MutableRefObject<DragTarget>;

export type Vec3 = readonly [number, number, number];

/** A posed arm, in the model's space: +x is the avatar's left, +y up, +z forward. */
export interface ArmGoal {
  wrist: Vec3;
  /** The direction the elbow bends toward. */
  elbow: Vec3;
  /** Where the fingers point. */
  fingers: Vec3;
  /** Where the back of the hand faces. */
  back: Vec3;
  /** Finger bend per joint, in radians. */
  curl: number;
  /** Where the thumb points. Leave out to keep it relaxed. */
  thumb?: Vec3;
}
