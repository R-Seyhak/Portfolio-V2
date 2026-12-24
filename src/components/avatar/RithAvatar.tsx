'use client';

/**
 * Animated portfolio character. Runs its own AnimationMixer and applies, in
 * this order every frame: mixer update, held expressions, posture, eye contact
 * with the camera, head and eye look, then the arms.
 */
import * as THREE from 'three';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import type { ThreeElements } from '@react-three/fiber';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { loaderDone } from '../loader/loaderClient';
import { fromLoadingScreen } from '../loader/loaderDownload';
import {
  ANIMATION,
  ARM_GOALS,
  BLINK,
  GESTURE_HEAD,
  GLASSES_ARMS,
  HEAD_ANCHOR,
  HOVER,
  MODEL_URL,
  POINTER,
  READY,
  REACTIONS,
  WAVE,
} from './avatar.config';
import {
  applyArmGoal,
  applyScratchArm,
  createPoseArm,
  createScratchArm,
  mirrorGoal,
  poseArmBones,
  scratchArmBones,
} from './avatarArm';
import { createCalmWave } from './avatarClips';
import { advanceGesture, createGestureState, releaseGesture, startGesture } from './avatarGestures';
import { createGaze } from './avatarGaze';
import { createGlassesArms } from './avatarGlasses';
import { cloneAvatarScene } from './avatarInstance';
import { whenGpuIdle } from './avatarReady';
import type {
  BodyDirector,
  DragTargetRef,
  EnterOptions,
  FaceState,
  GestureName,
  HeadAnchor,
  HoldOptions,
  HoldResult,
  LookTargetRef,
  Mood,
  MorphName,
  OneShotClip,
  RithAvatarHandle,
} from './avatar.types';

type GroupProps = ThreeElements['group'];

export interface RithAvatarProps extends Omit<GroupProps, 'ref'> {
  autoBlink?: boolean;
  /** False while off-screen, so no blink timers run. */
  active?: boolean;
  lookTarget?: LookTargetRef;
  /** While the visitor is turning the avatar, the head stops following the cursor. */
  drag?: DragTargetRef;
  /** Simplifies procedural gestures for visitors who prefer less motion. */
  reducedMotion?: boolean;
  fade?: number;
  /** Called once the GPU has finished the first posed frame. */
  onReady?: () => void;
  /**
   * Draws a second figure from the same download: its own skeleton and pose,
   * sharing the geometry, materials and textures. The Hero leaves this off.
   */
  asClone?: boolean;
  /** Extra body clips, and the travel that belongs to them. Must not change after mounting. */
  director?: BodyDirector;
}

const ONE_SHOTS: OneShotClip[] = ['GreetingWave', 'HeadTilt', 'HappyReaction'];
const MORPH_NAMES: MorphName[] = ['smile', 'mouthOpen', 'browRaise', 'blinkLeft', 'blinkRight', 'blinkBoth'];
const MAX_FRAME_DELTA = 1 / 15;
const SHRUG_RIGHT = mirrorGoal(ARM_GOALS.shrug);
/** Height of the Head bone in the rest pose, which HEAD_ANCHOR is measured against. */
const HEAD_BONE_Y = GLASSES_ARMS.headOrigin[1];

/** A moment of eye contact. `result` is set once the eyes have arrived, or time has run out. */
interface Hold extends HoldOptions {
  waited: number;
  held: number;
  result: HoldResult | null;
  onDone: (result: HoldResult) => void;
}

const NEUTRAL_FACE: FaceState = {
  smile: 0,
  browRaise: 0,
  mouthOpen: 0,
  lids: 0,
  look: 1,
  lift: 0,
  relax: 0,
  aim: { head: 0, eyes: 0, palm: 0 },
  mood: { smile: 0, browRaise: 0, mouthOpen: 0, share: 0 },
};
const isMood = (key: MorphName): key is keyof Mood => key === 'smile' || key === 'browRaise' || key === 'mouthOpen';

// Draco is off because this model uses meshopt, so no decoder is fetched from a CDN.
const USE_DRACO = false;
const USE_MESHOPT = true;

export const RithAvatar = forwardRef<RithAvatarHandle, RithAvatarProps>(function RithAvatar(
  {
    autoBlink = true,
    active = true,
    lookTarget,
    drag,
    reducedMotion = false,
    fade = ANIMATION.crossfade,
    onReady,
    asClone = false,
    director,
    ...props
  },
  ref,
) {
  const gltf = useGLTF(MODEL_URL, USE_DRACO, USE_MESHOPT);
  const { animations } = gltf;
  const scene = useMemo(
    () => (asClone ? cloneAvatarScene(gltf.scene, gltf.parser.json.nodes) : gltf.scene),
    [asClone, gltf],
  );
  const root = useRef<THREE.Group>(null);
  const getThree = useThree((state) => state.get);

  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);
  const actions = useMemo(() => {
    const map: Record<string, THREE.AnimationAction | undefined> = {};
    for (const clip of animations) {
      map[clip.name] = mixer.clipAction(clip.name === WAVE.clip ? createCalmWave(clip) : clip);
    }
    for (const clip of director?.clips ?? []) map[clip.name] = mixer.clipAction(clip);
    return map;
  }, [animations, mixer, director]);

  useEffect(
    () => () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
    },
    [mixer, scene],
  );

  const lookBones = useMemo(() => {
    const get = (name: string) => scene.getObjectByName(name) ?? null;
    scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      // Skinned bounds come from the bind pose, and the wave reaches outside them.
      if (mesh.isMesh) mesh.frustumCulled = false;
    });
    // `base` starts at the rest pose: the eye bones are never written by a clip.
    const entry = (bone: THREE.Object3D | null, share: number) => ({
      bone,
      share,
      base: bone ? bone.quaternion.clone() : new THREE.Quaternion(),
    });
    const body = [
      entry(get('Chest'), POINTER.chest),
      entry(get('UpperChest'), POINTER.upperChest),
      entry(get('Neck'), POINTER.neck),
      entry(get('Head'), POINTER.head),
    ];
    const eyes = [entry(get('LeftEye'), 1), entry(get('RightEye'), 1)];
    return { body, eyes, all: [...body, ...eyes] };
  }, [scene]);

  // Procedural layer: extra bones it writes to, and the arm solvers.
  const gestureRig = useMemo(() => {
    const arm = createScratchArm(scene, animations);
    const left = createPoseArm(scene, 'Left');
    const right = createPoseArm(scene, 'Right');
    const leftShoulder = scene.getObjectByName('LeftShoulder') ?? null;
    const rightShoulder = scene.getObjectByName('RightShoulder') ?? null;
    const extra = new Set<THREE.Object3D>([
      ...scratchArmBones(arm),
      ...poseArmBones(left),
      ...poseArmBones(right),
    ]);
    if (leftShoulder) extra.add(leftShoulder);
    if (rightShoulder) extra.add(rightShoulder);
    return {
      arm,
      left,
      right,
      leftShoulder,
      rightShoulder,
      posed: [...extra].map((bone) => ({ bone, base: bone.quaternion.clone() })),
    };
  }, [scene, animations]);
  const gesture = useMemo(createGestureState, []);
  const gaze = useMemo(() => (director ? createGaze(scene, director.gaze) : null), [director, scene]);

  // Found by morphTargetDictionary because the web GLB has generic mesh names.
  const morphMeshes = useMemo(() => {
    const list: THREE.Mesh[] = [];
    scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.morphTargetDictionary) list.push(mesh);
    });
    return list;
  }, [scene]);

  // ---- clip control -------------------------------------------------------
  const current = useRef<THREE.AnimationAction | null>(null);
  const settledAt = useRef(0);
  const clipDone = useRef<(() => void) | null>(null);

  // With a director, clips can interrupt each other, so the blend starts from
  // whatever mix is on screen and the weights always add up to 1.
  const blend = useRef({ k: 1, seconds: 1, carried: 0, from: new Map<THREE.AnimationAction, number>() });
  const hold = useRef<Hold | null>(null);
  const holdGaze = useCallback((options: HoldOptions, onDone: Hold['onDone']) => {
    hold.current = { ...options, waited: 0, held: 0, result: null, onDone };
  }, []);

  const enter = useCallback(
    (name: string, { loop = false, fade: seconds = fade, onDone }: EnterOptions = {}) => {
      const next = actions[name];
      if (!director || !next) return false;
      hold.current = null;
      // A loop that is already playing carries on, instead of blending into itself.
      if (loop && next === current.current && next.isRunning()) {
        clipDone.current = onDone ?? null;
        return true;
      }
      const { from } = blend.current;
      from.clear();
      for (const action of Object.values(actions)) {
        if (!action || action === actions.Blink || action === next || !action.isScheduled()) continue;
        from.set(action, action.getEffectiveWeight());
      }
      // A loop that is still fading out picks up where it is. Anything else starts over.
      const carried = loop && next.isScheduled() ? next.getEffectiveWeight() : 0;
      if (!carried) next.reset();
      const rest = [...from.values()].reduce((sum, weight) => sum + weight, 0) || 1;
      for (const [action, weight] of from) from.set(action, (weight / rest) * (1 - carried));
      next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      next.clampWhenFinished = true;
      next.enabled = true;
      next.paused = false;
      next.setEffectiveTimeScale(1).play();
      blend.current.k = from.size && seconds > 0 ? 0 : 1;
      blend.current.seconds = Math.max(seconds, 1e-3);
      blend.current.carried = carried;
      next.setEffectiveWeight(blend.current.k === 1 ? 1 : carried);
      current.current = next;
      settledAt.current = mixer.time + seconds;
      clipDone.current = onDone ?? null;
      return true;
    },
    [actions, director, fade, mixer],
  );

  const advanceBlend = useCallback((delta: number) => {
    const state = blend.current;
    const next = current.current;
    if (!next || state.k >= 1) return;
    state.k = Math.min(1, state.k + delta / state.seconds);
    const eased = state.k * state.k * (3 - 2 * state.k);
    next.setEffectiveWeight(state.carried + (1 - state.carried) * eased);
    for (const [action, weight] of state.from) {
      if (state.k >= 1) action.stop();
      else action.setEffectiveWeight(weight * (1 - eased));
    }
    if (state.k >= 1) state.from.clear();
  }, []);

  const play = useCallback(
    (name: OneShotClip, onDone?: () => void) => {
      const idle = actions.Idle;
      const next = actions[name];
      if (!idle || !next || gesture.name) return false;
      const from = current.current ?? idle;
      // A one-shot is playing, or still blending back to Idle: let it finish.
      if (from !== idle || mixer.time < settledAt.current) return false;
      if (director) return enter(name, { onDone });
      next.stopFading().reset().setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
      next.setEffectiveWeight(1).play();
      from.crossFadeTo(next, fade, false);
      current.current = next;
      clipDone.current = onDone ?? null;
      return true;
    },
    [actions, director, enter, fade, mixer, gesture],
  );

  const perform = useCallback(
    (name: GestureName, onDone?: () => void) => {
      const idle = actions.Idle;
      if (!idle || gesture.name === name) return false;
      // Gestures start from Idle, so a body clip gets to finish first.
      if ((current.current ?? idle) !== idle || mixer.time < settledAt.current) return false;
      startGesture(gesture, name, reducedMotion, onDone);
      return true;
    },
    [actions, gesture, mixer, reducedMotion],
  );

  const release = useCallback(() => releaseGesture(gesture), [gesture]);

  const headAnchor = useCallback((): HeadAnchor => {
    const { camera } = getThree();
    const group = root.current;
    camera.updateMatrixWorld();
    group?.updateWorldMatrix(true, false);
    const head = director ? lookBones.body[3].bone : null;
    if (head) {
      // The body sits, walks and turns here, so the marks follow the head bone itself.
      head.updateWorldMatrix(true, false);
      const { center, halfWidth, top } = HEAD_ANCHOR;
      const middle = new THREE.Vector3(0, center[1] - HEAD_BONE_Y, 0).applyMatrix4(head.matrixWorld);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const at = (x: number, y: number) => {
        const point = middle.clone().addScaledVector(right, x);
        point.y += y;
        point.project(camera);
        return { x: (point.x + 1) / 2, y: (1 - point.y) / 2 };
      };
      return { x: at(0, 0).x, right: at(halfWidth, 0).x, top: at(0, top - center[1]).y };
    }
    const toStage = (x: number, y: number) => {
      const point = new THREE.Vector3(x, y, HEAD_ANCHOR.center[2]);
      if (group) point.applyMatrix4(group.matrixWorld);
      point.project(camera);
      return { x: (point.x + 1) / 2, y: (1 - point.y) / 2 };
    };
    return {
      x: toStage(HEAD_ANCHOR.center[0], HEAD_ANCHOR.center[1]).x,
      right: toStage(HEAD_ANCHOR.center[0] + HEAD_ANCHOR.halfWidth, HEAD_ANCHOR.center[1]).x,
      top: toStage(HEAD_ANCHOR.center[0], HEAD_ANCHOR.top).y,
    };
  }, [director, getThree, lookBones]);

  const blink = useCallback(() => {
    const action = actions.Blink;
    if (!action || action.isRunning()) return;
    action.reset().setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = false;
    action.play();
  }, [actions]);

  const expressionTargets = useRef<Partial<Record<MorphName, number>>>({});
  const expressions = useRef<Partial<Record<MorphName, number>>>({});
  const setMorph = useCallback((name: MorphName, value: number) => {
    expressionTargets.current[name] = THREE.MathUtils.clamp(value, 0, 1);
  }, []);

  const hoverTarget = useRef(0);
  const setHover = useCallback((hovering: boolean) => {
    hoverTarget.current = hovering ? 1 : 0;
  }, []);

  useImperativeHandle(
    ref,
    () => ({ enter, holdGaze, play, blink, setMorph, setHover, perform, release, headAnchor }),
    [enter, holdGaze, play, blink, setMorph, setHover, perform, release, headAnchor],
  );

  useEffect(() => {
    const idle = director ? actions[director.initialClip] : actions.Idle;
    if (!idle) return;
    idle.reset().setLoop(THREE.LoopRepeat, Infinity).play();
    current.current = idle;
    return () => {
      idle.stop();
    };
  }, [actions, director]);

  // All clips start and end on the same pose, so this blend never snaps.
  useEffect(() => {
    const onFinished = (event: { action: THREE.AnimationAction }) => {
      const idle = actions.Idle;
      if (director) {
        // A clip that was cut short must not report that it finished.
        if (event.action !== current.current) return;
        const finished = clipDone.current;
        clipDone.current = null;
        if (ONE_SHOTS.some((name) => actions[name] === event.action)) enter('Idle', { loop: true });
        finished?.();
        return;
      }
      if (!idle || !ONE_SHOTS.some((name) => actions[name] === event.action)) return;
      idle.reset().setLoop(THREE.LoopRepeat, Infinity).play();
      event.action.crossFadeTo(idle, fade, false);
      current.current = idle;
      settledAt.current = mixer.time + fade;
      const done = clipDone.current;
      clipDone.current = null;
      done?.();
    };
    mixer.addEventListener('finished', onFinished as never);
    return () => mixer.removeEventListener('finished', onFinished as never);
  }, [mixer, actions, director, enter, fade]);

  const face = useRef<FaceState>(NEUTRAL_FACE);

  useEffect(() => {
    if (!autoBlink || !active) return;
    let timer = 0;
    let doubleTimer = 0;
    // The sleep gestures own the eyelids, so the blink schedule just skips its turn.
    const blinkIfAwake = () => {
      const asleep = gesture.name === 'fallingAsleep' || gesture.name === 'sleeping';
      if (!asleep && face.current.lids < 0.05) blink();
    };
    const schedule = () => {
      const wait = BLINK.minMs + Math.random() * (BLINK.maxMs - BLINK.minMs);
      timer = window.setTimeout(() => {
        blinkIfAwake();
        if (Math.random() < BLINK.doubleChance) {
          doubleTimer = window.setTimeout(blinkIfAwake, BLINK.doubleGapMs);
        }
        schedule();
      }, wait);
    };
    schedule();
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(doubleTimer);
    };
  }, [autoBlink, active, blink, gesture]);

  // Added before the ready gate below, so their shader is compiled with the rest.
  useEffect(() => {
    const head = scene.getObjectByName('Head');
    if (!head) return;
    const arms = createGlassesArms();
    head.add(arms);
    return () => {
      head.remove(arms);
      arms.geometry.dispose();
      (arms.material as THREE.Material).dispose();
    };
  }, [scene]);

  // ---- ready gate ---------------------------------------------------------
  // Shaders and textures are prepared first, then the first posed frame is drawn,
  // and only when the GPU has finished it does the avatar count as visible.
  const readyPhase = useRef<'preparing' | 'drawing' | 'waiting'>('preparing');
  const framesDrawn = useRef(0);
  const cancelGpuWait = useRef<(() => void) | null>(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    let alive = true;
    const { gl, scene: world, camera } = getThree();
    let timeout = 0;
    const limit = new Promise<void>((resolve) => {
      timeout = window.setTimeout(resolve, READY.compileTimeoutMs);
    });
    Promise.race([gl.compileAsync(world, camera).catch(() => undefined), limit]).then(() => {
      window.clearTimeout(timeout);
      if (!alive) return;
      (director ? world : scene).traverse((object) => {
        const material = (object as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (!material) return;
        for (const texture of [material.map, material.normalMap, material.roughnessMap, material.aoMap, material.emissiveMap]) {
          if (texture) gl.initTexture(texture);
        }
      });
      readyPhase.current = 'drawing';
    });
    return () => {
      alive = false;
      window.clearTimeout(timeout);
      cancelGpuWait.current?.();
      cancelGpuWait.current = null;
    };
  }, [director, getThree, scene]);

  // ---- per-frame update ---------------------------------------------------
  const look = useRef({ x: 0, y: 0, eyeX: 0, eyeY: 0, hover: 0 });
  const added = useMemo(() => new Map<THREE.Mesh, number[]>(), []);
  const scratch = useMemo(
    () => ({
      lens: new THREE.Vector3(),
      delta: new THREE.Quaternion(),
      parent: new THREE.Quaternion(),
      parentInverse: new THREE.Quaternion(),
      facing: new THREE.Quaternion(),
      euler: new THREE.Euler(0, 0, 0, 'YXZ'),
    }),
    [],
  );

  useFrame((state, rawDelta) => {
    // Off-screen figures hold their pose, so only the visible one is animated.
    if (!active) return;
    const delta = Math.min(rawDelta, MAX_FRAME_DELTA);

    // Take last frame's offsets back out. The mixer only writes a value when it
    // changes, and the eye bones have no tracks at all, so without this the
    // look rotation would build up frame after frame.
    for (const mesh of morphMeshes) {
      const influences = mesh.morphTargetInfluences;
      const offsets = added.get(mesh);
      if (influences && offsets) {
        for (let i = 0; i < influences.length; i++) influences[i] -= offsets[i];
      }
    }
    for (const { bone, base } of lookBones.all) bone?.quaternion.copy(base);
    for (const { bone, base } of gestureRig.posed) bone.quaternion.copy(base);

    // 1) Animation
    const finishedGesture = advanceGesture(gesture, delta, reducedMotion);
    const pose = gesture.pose;
    if (actions.Idle) actions.Idle.timeScale = pose.idleSpeed;
    if (director) advanceBlend(delta);
    mixer.update(delta);
    const body = current.current;
    if (director && body) {
      const eased = blend.current.k * blend.current.k * (3 - 2 * blend.current.k);
      state.camera.getWorldPosition(scratch.lens);
      face.current = director.afterMixer({ clip: body.getClip().name, time: body.time, blend: eased }, delta, scratch.lens);
    }
    const directed = face.current;
    for (const { bone, base } of lookBones.all) if (bone) base.copy(bone.quaternion);
    for (const { bone, base } of gestureRig.posed) base.copy(bone.quaternion);

    // 2) Held expressions, added on top of the clip
    const held = expressions.current;
    for (const key of Object.keys(expressionTargets.current) as MorphName[]) {
      const target = expressionTargets.current[key] ?? 0;
      const value = THREE.MathUtils.damp(held[key] ?? 0, target, ANIMATION.expressionSpeed, delta);
      held[key] = Math.abs(value - target) < 0.001 ? target : value;
    }
    const heldShare = 1 - pose.expressionMute;
    for (const mesh of morphMeshes) {
      const influences = mesh.morphTargetInfluences;
      const dictionary = mesh.morphTargetDictionary;
      if (!influences || !dictionary) continue;
      let offsets = added.get(mesh);
      if (!offsets) {
        offsets = new Array<number>(influences.length).fill(0);
        added.set(mesh, offsets);
      }
      offsets.fill(0);
      for (const key of MORPH_NAMES) {
        const index = dictionary[key];
        if (index === undefined) continue;
        const gestureValue =
          key === 'browRaise'
            ? pose.browRaise + directed.browRaise
            : key === 'mouthOpen'
              ? pose.mouthOpen + directed.mouthOpen
              : key === 'smile'
                ? pose.smile + directed.smile
                : key === 'blinkBoth'
                  ? pose.lids + directed.lids
                  : 0;
        const value = (held[key] ?? 0) * heldShare + gestureValue;
        const { mood } = directed;
        if (!value && !mood.share) continue;
        let next = Math.min(1, influences[index] + value);
        if (isMood(key)) next = THREE.MathUtils.lerp(next, mood[key], mood.share);
        offsets[index] = next - influences[index];
        influences[index] = next;
      }
    }

    // 3) Gesture posture, then head and eyes eased toward the target and back to neutral
    const { delta: rotation, parent, parentInverse, euler, facing } = scratch;
    // Turns are relative to the way the body faces, which only a director changes.
    if (director && root.current) root.current.getWorldQuaternion(facing).invert();
    else facing.identity();
    const turnBone = (bone: THREE.Object3D | null, pitch: number, yaw: number, roll: number) => {
      if (!bone?.parent || (!pitch && !yaw && !roll)) return;
      bone.parent.getWorldQuaternion(parent).premultiply(facing);
      parentInverse.copy(parent).invert();
      euler.set(pitch, yaw, roll);
      // World-space turn expressed in the bone's parent space: P^-1 * R * P
      rotation.setFromEuler(euler).premultiply(parentInverse).multiply(parent);
      bone.quaternion.premultiply(rotation);
    };
    const [, upperChest, neckBone, headBone] = lookBones.body;
    const [eyeLeft, eyeRight] = lookBones.eyes;
    const lift = pose.shoulderLift * REACTIONS.shoulderLift;
    turnBone(upperChest.bone, pose.chestPitch, 0, pose.chestRoll);
    turnBone(gestureRig.leftShoulder, 0, 0, lift);
    turnBone(gestureRig.rightShoulder, 0, 0, -lift);
    // A director's stance goes on top of Idle: weight on one side, arms loose at the sides.
    const stance = directed.relax > 1e-3 ? director?.stance : undefined;
    if (stance) {
      const { relax } = directed;
      turnBone(upperChest.bone, 0, 0, stance.chestRoll * relax);
      turnBone(gestureRig.leftShoulder, 0, 0, -stance.shoulderDrop * relax);
      turnBone(gestureRig.rightShoulder, 0, 0, stance.shoulderDrop * relax);
      for (const [i, arm] of [gestureRig.left, gestureRig.right].entries()) {
        if (!arm) continue;
        turnBone(arm.upper, 0, 0, (i ? 1 : -1) * stance.armIn[i] * relax);
        turnBone(arm.lower, -stance.elbow[i] * relax, 0, 0);
      }
    }
    // Eye contact takes over from the plain lift. A gesture that moves the head gets it back.
    const steady = 1 - pose.lookMute;
    const headPitch = pose.headPitch - directed.lift * (1 - directed.aim.head * steady);
    const headRoll = pose.headRoll + (stance ? stance.headRoll * directed.relax : 0);
    turnBone(neckBone.bone, headPitch * GESTURE_HEAD.neck, pose.headYaw * GESTURE_HEAD.neck, headRoll * GESTURE_HEAD.neck);
    turnBone(headBone.bone, headPitch * GESTURE_HEAD.head, pose.headYaw * GESTURE_HEAD.head, headRoll * GESTURE_HEAD.head);
    turnBone(eyeLeft.bone, pose.eyePitch, pose.eyeYaw, 0);
    turnBone(eyeRight.bone, pose.eyePitch, pose.eyeYaw, 0);

    // 4) Eye contact: torso, neck and head, then the eyes for whatever is left, then the palm
    if (gaze) {
      const { lens } = scratch;
      gaze.aimHead(lens, directed.aim.head * steady, delta);
      gaze.aimEyes(lens, directed.aim.eyes * steady);
      gaze.aimPalm(lens, directed.aim.palm, delta);
    }

    // 5) The pointer, on top of all that
    const target = lookTarget?.current;
    const following = Boolean(target?.active) && !drag?.current.active;
    const lookShare = steady * directed.look;
    const targetX = following && target ? target.x * lookShare : 0;
    const targetY = following && target ? target.y * lookShare : 0;
    const eased = look.current;
    eased.x = THREE.MathUtils.damp(eased.x, targetX, POINTER.headSpeed, delta);
    eased.y = THREE.MathUtils.damp(eased.y, targetY, POINTER.headSpeed, delta);
    eased.eyeX = THREE.MathUtils.damp(eased.eyeX, targetX, POINTER.eyeSpeed, delta);
    eased.eyeY = THREE.MathUtils.damp(eased.eyeY, targetY, POINTER.eyeSpeed, delta);
    const yaw = THREE.MathUtils.clamp(eased.x, -1, 1) * POINTER.maxYaw;
    const headY = THREE.MathUtils.clamp(eased.y, -1, 1);
    const pitch = -headY * (headY > 0 ? POINTER.maxPitchUp : POINTER.maxPitchDown);

    if (Math.abs(yaw) > 1e-4 || Math.abs(pitch) > 1e-4) {
      for (const { bone, share } of lookBones.body) turnBone(bone, pitch * share, yaw * share, 0);
    }

    const hoverGoal = reducedMotion ? 0 : hoverTarget.current * lookShare;
    eased.hover = THREE.MathUtils.damp(eased.hover, hoverGoal, HOVER.speed, delta);
    if (eased.hover > 1e-3) turnBone(headBone.bone, 0, 0, eased.hover * HOVER.tilt);

    const eyeYaw = THREE.MathUtils.clamp(eased.eyeX, -1, 1) * POINTER.eyeYaw;
    const eyePitch = -THREE.MathUtils.clamp(eased.eyeY, -1, 1) * POINTER.eyePitch;
    if (Math.abs(eyeYaw) > 1e-4 || Math.abs(eyePitch) > 1e-4) {
      turnBone(eyeLeft.bone, eyePitch, eyeYaw, 0);
      turnBone(eyeRight.bone, eyePitch, eyeYaw, 0);
    }

    // 6) The arms go last so a hand stays put wherever the body ended up
    if (gestureRig.arm && headBone.bone && pose.arm > 0.001) {
      applyScratchArm(gestureRig.arm, headBone.bone, pose.arm, pose.rub);
    }
    if (gestureRig.right && pose.thumbsArm > 0.001) {
      applyArmGoal(gestureRig.right, scene, ARM_GOALS.thumbsUp, pose.thumbsArm);
    }
    if (pose.shrugArms > 0.001) {
      if (gestureRig.left) applyArmGoal(gestureRig.left, scene, ARM_GOALS.shrug, pose.shrugArms);
      if (gestureRig.right) applyArmGoal(gestureRig.right, scene, SHRUG_RIGHT, pose.shrugArms);
    }
    if (gestureRig.left && pose.watchArm > 0.001) {
      applyArmGoal(gestureRig.left, scene, ARM_GOALS.checkWatch, pose.watchArm);
    }
    if (gestureRig.right && pose.presentArm > 0.001) {
      applyArmGoal(gestureRig.right, scene, ARM_GOALS.present, pose.presentArm);
    }

    if (readyPhase.current === 'drawing') {
      framesDrawn.current += 1;
      if (framesDrawn.current === 2) {
        readyPhase.current = 'waiting';
        cancelGpuWait.current = whenGpuIdle(state.gl.getContext() as WebGL2RenderingContext, () => {
          cancelGpuWait.current = null;
          onReadyRef.current?.();
        });
      }
    }
    finishedGesture?.();

    // Counted in frames of the scene, so a hidden tab or a slow phone never cuts it short.
    const beat = hold.current;
    if (beat) {
      if (!beat.result) {
        const error = gaze ? gaze.error(scratch.lens) : Infinity;
        beat.waited += delta;
        const met = error <= beat.tolerance;
        if (met || beat.waited >= beat.timeout) beat.result = { met, error };
      } else {
        beat.held += delta;
        if (beat.held >= beat.seconds) {
          hold.current = null;
          beat.onDone(beat.result);
        }
      }
    }
  });

  return (
    <group ref={root} {...props} dispose={null}>
      <primitive object={scene} />
    </group>
  );
});

loaderDone('code');
useGLTF.preload(MODEL_URL, USE_DRACO, USE_MESHOPT, fromLoadingScreen('model'));

export default RithAvatar;
