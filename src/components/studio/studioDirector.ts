import * as THREE from 'three';
import type { MutableRefObject } from 'react';
import { WAVE } from '../avatar/avatar.config';
import type { BodyDirector, BodyState, FaceState } from '../avatar/avatar.types';
import { CALM_CLIPS, GAZE, GREETING, MOOD, PALM_TURN, STAGES, STANCE, STAND_FACE } from './studio.config';
import type { GreetingStage } from './studio.config';

/**
 * The small nodes that travel with each clip in rith-studio-animations.glb. Everything
 * else in the file is a bone.
 */
const CONTROLS = ['StudioRoot', 'ChairRoot', 'ChairTurn', 'FaceCtrl', 'LidCtrl', 'MouseCtrl'] as const;
type Control = (typeof CONTROLS)[number];

/** Avatar clips in which it stands. */
const STANDING = new Set(['Idle', 'GreetingWave', 'HeadTilt', 'HappyReaction']);
/** These animate the mouth themselves. */
const OWN_FACE = new Set(['GreetingWave', 'HappyReaction']);
const LOOK_EASE = 4;
const STANCE_EASE = 2.4;
const AIM_EASE = 9;
/** Dragged this far round, in radians, the avatar stops looking into the camera. */
const DRAG_RELEASE = 0.35;
const UP = new THREE.Vector3(0, 1, 0);

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;

interface Travel {
  root: THREE.Vector3;
  rootTurn: THREE.Quaternion;
  chair: THREE.Vector3;
  chairTurn: THREE.Quaternion;
  mouse: THREE.Vector3;
  /** smile, browRaise, mouthOpen */
  face: THREE.Vector3;
  lids: number;
}

const createTravel = (): Travel => ({
  root: new THREE.Vector3(),
  rootTurn: new THREE.Quaternion(),
  chair: new THREE.Vector3(),
  chairTurn: new THREE.Quaternion(),
  mouse: new THREE.Vector3(),
  face: new THREE.Vector3(),
  lids: 0,
});

function copyTravel(to: Travel, from: Travel) {
  to.root.copy(from.root);
  to.rootTurn.copy(from.rootTurn);
  to.chair.copy(from.chair);
  to.chairTurn.copy(from.chairTurn);
  to.mouse.copy(from.mouse);
  to.face.copy(from.face);
  to.lids = from.lids;
}

type Reader = (time: number) => ArrayLike<number>;
type Readers = Partial<Record<Control, { position?: Reader; quaternion?: Reader }>>;

export interface StudioDirector extends BodyDirector {
  /** The group around the avatar. Set by the scene before the first frame. */
  body: { current: THREE.Object3D | null };
  /** Finds the parts of the room that the clips move. */
  attach: (room: THREE.Object3D) => void;
  /** Extra turn from dragging the standing avatar, in radians. */
  spin: { yaw: number; pitch: number };
  /** The clip on screen, for things that react to it, like the code on the monitor. */
  playing: { clip: string };
}

/**
 * Splits each clip into bones, which the avatar's own mixer plays, and travel, which is
 * read here at the same moment. Travel blends from wherever things are on screen, by the
 * same weight as the pose, so a foot that is planted in both clips stays planted.
 *
 * It also turns the stage of the hello into how firmly the avatar looks at the visitor,
 * what its face does, and how much it may follow the pointer.
 */
export function createStudioDirector(
  animations: THREE.AnimationClip[],
  initialClip: string,
  stage: Readonly<MutableRefObject<GreetingStage>>,
): StudioDirector {
  const controls = new Map<string, Readers>();
  const lengths = new Map(animations.map((clip) => [clip.name, clip.duration]));
  const clips = animations.map((clip) => {
    const readers: Readers = {};
    const bones: THREE.KeyframeTrack[] = [];
    for (const track of clip.tracks) {
      const dot = track.name.lastIndexOf('.');
      const node = track.name.slice(0, dot) as Control;
      if (!CONTROLS.includes(node)) {
        bones.push(track);
        continue;
      }
      const interpolant = (track as unknown as { createInterpolant: () => THREE.Interpolant }).createInterpolant();
      const property = track.name.slice(dot + 1) as 'position' | 'quaternion';
      (readers[node] ??= {})[property] = (time) => interpolant.evaluate(time) as ArrayLike<number>;
    }
    controls.set(clip.name, readers);
    return new THREE.AnimationClip(clip.name, clip.duration, bones);
  });

  const from = createTravel();
  const goal = createTravel();
  const live = createTravel();
  const face: FaceState = {
    smile: 0,
    browRaise: 0,
    mouthOpen: 0,
    lids: 0,
    look: 0,
    lift: 0,
    relax: 0,
    aim: { head: 0, eyes: 0, palm: 0 },
    mood: { smile: 0, browRaise: 0, mouthOpen: 0, share: 0 },
  };
  /** Runs from 0 to 1 while the pointer wins back the avatar's attention. */
  let attention = 0;
  const lensTurn = new THREE.Quaternion();
  const toLens = new THREE.Vector3();
  const body: StudioDirector['body'] = { current: null };
  const spin = { yaw: 0, pitch: 0 };
  const playing = { clip: initialClip };
  const spinTurn = new THREE.Quaternion();
  const spinEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  let parts: { chair?: THREE.Object3D; swivel?: THREE.Object3D; mouse?: THREE.Object3D; mouseHome: THREE.Vector3 } = {
    mouseHome: new THREE.Vector3(),
  };
  let started = false;

  const readGoal = (state: BodyState) => {
    copyTravel(goal, from);
    const readers = controls.get(state.clip);
    if (!readers) {
      // One of the avatar's own clips: it stays where the last one left it.
      goal.face.set(OWN_FACE.has(state.clip) ? 0 : STAND_FACE, 0, 0);
      goal.lids = 0;
      return;
    }
    const { time } = state;
    const vector = (control: Control, out: THREE.Vector3) => {
      const read = readers[control]?.position;
      if (read) out.fromArray(read(time));
    };
    const turn = (control: Control, out: THREE.Quaternion) => {
      const read = readers[control]?.quaternion;
      if (read) out.fromArray(read(time) as number[]).normalize();
    };
    vector('StudioRoot', goal.root);
    turn('StudioRoot', goal.rootTurn);
    vector('ChairRoot', goal.chair);
    turn('ChairTurn', goal.chairTurn);
    vector('MouseCtrl', goal.mouse);
    vector('FaceCtrl', goal.face);
    goal.lids = readers.LidCtrl?.position?.(time)[0] ?? 0;
  };

  /**
   * The model faces +Z, so its yaw is the direction to the camera on the ground. It eases in
   * by the clip's own time, over steps that are still being taken, and stays for the clips
   * that follow. The planted feet never turn.
   */
  const turnToLens = (time: number, lens: THREE.Vector3) => {
    const end = lengths.get(GREETING.turn.clip) ?? 0;
    toLens.copy(lens);
    body.current?.parent?.worldToLocal(toLens);
    toLens.sub(goal.root);
    lensTurn.setFromAxisAngle(UP, Math.atan2(toLens.x, toLens.z));
    goal.rootTurn.slerp(lensTurn, smoothstep(time, end * GREETING.turn.from, end));
  };

  /** Attention, eye contact and expression, all from the stage. */
  const readStage = (state: BodyState, delta: number) => {
    const { head, eyes, mood } = STAGES[stage.current];
    const free = 1 - clamp(Math.hypot(spin.yaw, spin.pitch) / DRAG_RELEASE, 0, 1);
    face.aim.head = damp(face.aim.head, head * free, AIM_EASE, delta);
    face.aim.eyes = damp(face.aim.eyes, eyes * free, AIM_EASE, delta);
    face.aim.palm =
      stage.current === 'wave' && state.clip === WAVE.clip
        ? smoothstep(state.time, ...PALM_TURN.in) * (1 - smoothstep(state.time, ...PALM_TURN.out))
        : 0;

    if (stage.current === 'idle') attention = Math.min(1, attention + delta / GREETING.pointerTrackingResumeDuration);
    else attention = damp(attention, 0, LOOK_EASE, delta);
    face.look = smoothstep(attention, 0, 1);

    const wanted = mood && (stage.current !== 'working' || CALM_CLIPS.has(state.clip)) ? mood : null;
    if (wanted) {
      // Coming from a clip's own face, there is nothing to ease from yet: the share does that.
      const fresh = face.mood.share < 0.01;
      for (const key of ['smile', 'browRaise', 'mouthOpen'] as const) {
        face.mood[key] = fresh ? wanted[key] : damp(face.mood[key], wanted[key], MOOD.speed, delta);
      }
    }
    face.mood.share = damp(face.mood.share, wanted ? 1 - MOOD.authored : 0, MOOD.speed, delta);
  };

  const afterMixer = (state: BodyState, delta: number, lens: THREE.Vector3) => {
    if (!started || state.clip !== playing.clip) {
      copyTravel(from, live);
      playing.clip = state.clip;
    }
    readGoal(state);
    if (state.clip === GREETING.turn.clip) turnToLens(state.time, lens);
    const k = started ? state.blend : 1;
    started = true;
    live.root.lerpVectors(from.root, goal.root, k);
    live.rootTurn.slerpQuaternions(from.rootTurn, goal.rootTurn, k);
    live.chair.lerpVectors(from.chair, goal.chair, k);
    live.chairTurn.slerpQuaternions(from.chairTurn, goal.chairTurn, k);
    live.mouse.lerpVectors(from.mouse, goal.mouse, k);
    live.face.lerpVectors(from.face, goal.face, k);
    live.lids = lerp(from.lids, goal.lids, k);

    const group = body.current;
    if (group) {
      group.position.copy(live.root);
      group.quaternion.copy(live.rootTurn);
      if (spin.yaw || spin.pitch) group.quaternion.multiply(spinTurn.setFromEuler(spinEuler.set(spin.pitch, spin.yaw, 0)));
    }
    parts.chair?.position.copy(live.chair);
    parts.swivel?.quaternion.copy(live.chairTurn);
    parts.mouse?.position.copy(parts.mouseHome).add(live.mouse);

    face.smile = live.face.x;
    face.browRaise = live.face.y;
    face.mouthOpen = live.face.z;
    face.lids = live.lids;
    const standing = STANDING.has(state.clip);
    face.lift = damp(face.lift, standing ? STANCE.lift : 0, LOOK_EASE, delta);
    // The looser stance waits for the hello to be over, so the hands hang still during it.
    const loose = state.clip === 'Idle' && stage.current === 'idle';
    face.relax = damp(face.relax, loose ? 1 : 0, STANCE_EASE, delta);
    readStage(state, delta);
    return face;
  };

  return {
    clips,
    initialClip,
    afterMixer,
    stance: STANCE,
    gaze: GAZE,
    body,
    spin,
    playing,
    attach(room) {
      const mouse = room.getObjectByName('Mouse');
      // Kept on the object, because a second mount finds the mouse wherever it was left.
      if (mouse) mouse.userData.home ??= mouse.position.clone();
      parts = {
        chair: room.getObjectByName('Chair'),
        swivel: room.getObjectByName('ChairSwivel'),
        mouse,
        mouseHome: (mouse?.userData.home as THREE.Vector3 | undefined) ?? new THREE.Vector3(),
      };
    },
  };
}
