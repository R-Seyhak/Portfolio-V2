import * as THREE from 'three';
import { applyArmGoal, createPoseArm, poseArmBones } from '../avatar/avatarArm';
import type { ArmGoal, BodyDirector, FaceState } from '../avatar/avatar.types';
import type { PerchChair } from './chair';
import { CHAIR, ENTRANCE, GAZE, GLANCE, GROUND, HABITS, HANDS, LINE_MS, LOOK, REST, SEAT, STANCE, WAVE } from './perch.config';
import type { Habit } from './perch.config';

const { clamp, damp, lerp, randFloat, randFloatSpread, smoothstep } = THREE.MathUtils;
const TURN = Math.PI * 2;
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const SIDES = ['Left', 'Right'] as const;
/** The bones that bend sideways, and each one's share. The head bends the other way. */
const SPINE = { Spine: 0.36, Chest: 0.34, UpperChest: 0.3 } as const;
const HEAD = { Neck: 0.45, Head: 0.55 } as const;
const EYES = ['LeftEye', 'RightEye'] as const;
/** Bones the seated pose sets itself, so the Idle clip leaves them alone. */
const POSED = /^Hips\.|^(Left|Right)(UpperArm|LowerArm|Hand|Thumb|Index|Middle|Ring|Little)/;
const FRET_SECONDS = 2.1;
const EASE = 6;

interface Leg {
  thigh: THREE.Object3D;
  shin: THREE.Object3D;
  foot: THREE.Object3D;
  rest: THREE.Quaternion[];
  /** Thigh and shin, and the height of the ankle when it stands. */
  lengths: [number, number];
  ankle: number;
  /** How the foot is turned when it is flat on the ground, in the model's axes. */
  flat: THREE.Quaternion;
}

/** Steady in the middle, with a short start and finish. */
const stroll = (t: number, ends = 0.14) => {
  const u = clamp(t, 0, 1);
  if (u < ends) return (u * u) / (2 * ends * (1 - ends));
  if (u > 1 - ends) return 1 - (1 - u) ** 2 / (2 * ends * (1 - ends));
  return (u - ends / 2) / (1 - ends);
};

/** A value on its way somewhere, with its speed. It starts as softly as it stops. */
const moving = () => ({ at: 0, speed: 0 });
const follow = (value: ReturnType<typeof moving>, goal: number, quickness: number, delta: number) => {
  const off = value.at - goal;
  const push = (value.speed + quickness * off) * delta;
  const fade = Math.exp(-quickness * delta);
  value.at = goal + (off + push) * fade;
  value.speed = (value.speed - quickness * push) * fade;
};

type Shadow = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;

/**
 * Where a chair on wheels goes when it is pulled along `path`: it always rolls straight
 * towards whoever pulls it, so it cuts the corners a little.
 */
function towed(path: THREE.Curve<THREE.Vector3>, length: number) {
  const steps = 160;
  const chair = path.getPointAt(0).sub(path.getTangentAt(0).multiplyScalar(length));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const hand = path.getPointAt(i / steps);
    chair.sub(hand).setLength(length).add(hand);
    return chair.clone();
  });
}

export interface PerchDirector extends BodyDirector {
  /** The group around the avatar. The scene sets it. */
  body: { current: THREE.Object3D | null };
  /** Hides whatever is behind the print. The scene sets it. */
  screen: { current: THREE.Object3D | null };
  /** The soft shadows on the ground. The scene sets them. */
  shadow: { current: Shadow | null };
  chairShadow: { current: Shadow | null };
  /** What it sits on. The scene sets it. */
  chair: { current: PerchChair | null };
  /** Finds the bones, while the avatar is still in its rest pose. */
  attach: (avatar: THREE.Object3D) => void;
  /** Plays the way in. With less motion, or if it has been in already, it is simply there. */
  arrive: (still: boolean, already: boolean, onSeated: () => void) => void;
  /** Meets the visitor's eyes for as long as they point at it. */
  attend: (on: boolean) => void;
  /** Looks up at the headline and shakes its head. */
  fret: () => void;
  /** Drops the current habit, so a reaction has the body to itself. */
  interrupt: () => void;
}

/** Idle without the parts that sit, leaning a little forward. */
function seatedIdle(idle: THREE.AnimationClip, lean: number) {
  const tracks = idle.tracks.filter((track) => !POSED.test(track.name)).map((track) => track.clone());
  const spine = tracks.find((track) => track.name === 'Spine.quaternion');
  if (spine) {
    const turn = new THREE.Quaternion().setFromAxisAngle(X, lean);
    const value = new THREE.Quaternion();
    for (let i = 0; i < spine.values.length; i += 4) {
      value.fromArray(spine.values, i).premultiply(turn).toArray(spine.values, i);
    }
  }
  return new THREE.AnimationClip('Idle', idle.duration, tracks);
}

const pick = (last: Habit | null): Habit => {
  const names = (Object.keys(HABITS) as Habit[]).filter((name) => name !== last);
  let left = Math.random() * names.reduce((sum, name) => sum + HABITS[name].weight, 0);
  return names.find((name) => (left -= HABITS[name].weight) <= 0) ?? names[0];
};

/**
 * Brings the avatar and its chair in, and gives it something to do. It runs inside the avatar's own frame
 * update, so it stops by itself off screen. The avatar's gestures play on top.
 */
export function createPerchDirector(animations: THREE.AnimationClip[]): PerchDirector {
  const idle = animations.find((clip) => clip.name === 'Idle');
  const home = new Map(
    (idle?.tracks ?? [])
      .filter((track) => POSED.test(track.name) && track.name.endsWith('.quaternion'))
      .map((track) => [track.name.split('.')[0], new THREE.Quaternion().fromArray(track.values)]),
  );

  let root: THREE.Object3D | null = null;
  let legs: Leg[] = [];
  let arms: { arm: NonNullable<ReturnType<typeof createPoseArm>>; rest: [THREE.Object3D, THREE.Quaternion][] }[] = [];
  /** Each bone of the spine, the head and the eyes, as the clip left it and as it was last turned. */
  let bends: { bone: THREE.Object3D; name: string; plain: THREE.Quaternion; bent: THREE.Quaternion }[] = [];
  const body: PerchDirector['body'] = { current: null };
  const screen: PerchDirector['screen'] = { current: null };
  const shadow: PerchDirector['shadow'] = { current: null };
  const chairShadow: PerchDirector['chairShadow'] = { current: null };
  const chair: PerchDirector['chair'] = { current: null };

  let stage: 'away' | 'arriving' | 'seated' = 'away';
  let time = 0;
  let still = false;
  let seated: (() => void) | null = null;
  let attending = false;
  let fretting = 0;
  let habit: Habit | null = null;
  let lastHabit: Habit | null = null;
  let habitTime = 0;
  let habitLength = 1;
  let quiet = 1.2;
  let side = 1;
  /** How much a foot taps, and how far it leans over. */
  let tapping = 0;
  let shift = 0;
  /** Where the head is, where the eyes are in it, and what is going on with them. */
  const headYaw = moving();
  const headPitch = moving();
  const eyes = { yaw: 0, pitch: 0 };
  const flick = { yaw: 0, pitch: 0, wait: 1 };
  const aimed = { yaw: 0, pitch: 0 };
  let blinking = 0;
  let shaking = 0;

  const path = new THREE.CatmullRomCurve3(ENTRANCE.path.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const pathLength = path.getLength();
  const trail = towed(path, ENTRANCE.tow);
  /** On the ground and on foot. All of it comes to rest once `sat` reaches 1. */
  const walk = { x: 0, z: 0, yaw: SEAT.yaw as number, air: 0, travelled: 0, stride: 0, sat: 1, sidle: 0, peek: 0, grip: 0, wave: 0 };
  /** Where the chair's column is, and which way the seat faces. */
  const ride = { x: 0, z: 0, yaw: SEAT.yaw as number, air: 0 };

  const face: FaceState = {
    smile: 0,
    browRaise: 0,
    mouthOpen: 0,
    lids: 0,
    // It looks around by itself, see `glance`.
    look: 0,
    lift: 0,
    relax: 0,
    aim: { head: 0, eyes: 0, palm: 0 },
    mood: { smile: 0, browRaise: 0, mouthOpen: 0, share: 0 },
  };

  const world = new THREE.Quaternion();
  const parent = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const at = new THREE.Vector3();
  const hip = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const across = new THREE.Vector3();
  const ankle = new THREE.Vector3();
  const upper = new THREE.Vector3();
  const lower = new THREE.Vector3();
  const seatFoot = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const level = new THREE.Quaternion();
  const hold = {
    wrist: [0, 0, 0] as [number, number, number],
    elbow: [-0.7, 0.1, -0.7],
    fingers: [0.12, -0.55, -0.83],
    back: [-0.1, 0.83, -0.55],
    curl: 0.5,
  } satisfies ArmGoal;
  const hello = {
    ...WAVE.arm,
    wrist: [...WAVE.arm.wrist] as [number, number, number],
    fingers: [...WAVE.arm.fingers] as [number, number, number],
  } satisfies ArmGoal;

  /** Turns a bone so that the next joint lies in `direction`, in the scene. */
  const aim = (bone: THREE.Object3D, next: THREE.Object3D, direction: THREE.Vector3) => {
    bone.getWorldPosition(at);
    next.getWorldPosition(from).sub(at).normalize();
    turn.setFromUnitVectors(from, to.copy(direction).normalize());
    bone.getWorldQuaternion(world).premultiply(turn);
    bone.parent!.getWorldQuaternion(parent).invert();
    bone.quaternion.copy(parent).multiply(world);
  };
  /** Turns a bone around an axis of the scene. */
  const swivel = (bone: THREE.Object3D, axis: THREE.Vector3, angle: number) => {
    bone.parent!.getWorldQuaternion(parent);
    turn.setFromAxisAngle(axis, angle).multiply(parent).premultiply(parent.invert());
    bone.quaternion.premultiply(turn);
  };

  const castShadow = (blob: Shadow | null, x: number, z: number, strength: number) => {
    if (!blob) return;
    blob.visible = strength > 0.01;
    blob.position.set(x, GROUND, z);
    blob.material.opacity = strength;
  };

  /** How far ahead of the hips a foot is, from -1 to 1, and how high it is lifted. */
  const step = (i: number) => {
    const cycle = (walk.travelled / (2 * ENTRANCE.gait.step) + i / 2) % 1;
    // On the ground it moves back exactly as fast as the body moves on, so it never slides.
    if (cycle < 0.5) return { reach: 1 - cycle * 4, lift: 0 };
    const u = (cycle - 0.5) * 2;
    return { reach: smoothstep(u, 0, 1) * 2 - 1, lift: Math.sin(u * Math.PI) };
  };

  /** How far each foot is on its way to the edge: the outer one leads, and the inner one leads back. */
  const sidestep = (i: number) => {
    const u = i ? smoothstep(walk.sidle, 0.42, 0.95) : smoothstep(walk.sidle, 0.05, 0.58);
    return { side: u * ENTRANCE.peek.step, lift: Math.sin(u * Math.PI) * ENTRANCE.peek.lift };
  };

  /** Moves the eyes towards `gaze` at once, and the head after them. */
  const glance = ([yaw, pitch]: readonly number[], delta: number) => {
    const { head, headSpeed, eyeSpeed, eyes: reach, blink } = GLANCE;
    if (Math.hypot(yaw - aimed.yaw, pitch - aimed.pitch) > blink.from && blinking <= 0) blinking = blink.seconds;
    aimed.yaw = yaw;
    aimed.pitch = pitch;
    blinking = Math.max(0, blinking - delta);
    face.lids = still ? 0 : Math.sin((blinking / blink.seconds) * Math.PI);

    flick.wait -= delta;
    if (flick.wait <= 0 && !still) {
      flick.wait = randFloat(...(GLANCE.flick.every as unknown as [number, number]));
      flick.yaw = randFloatSpread(2) * GLANCE.flick.reach[0];
      flick.pitch = randFloatSpread(2) * GLANCE.flick.reach[1];
    }
    follow(headYaw, yaw * head, headSpeed, delta);
    follow(headPitch, pitch * head, headSpeed, delta);
    // The eyes cover whatever the head has not, also while it shakes.
    const left = yaw + flick.yaw - headYaw.at - shaking;
    eyes.yaw = damp(eyes.yaw, clamp(left, -reach[0], reach[0]), eyeSpeed, delta);
    eyes.pitch = damp(eyes.pitch, clamp(pitch + flick.pitch - headPitch.at, -reach[1], reach[1]), eyeSpeed, delta);
  };

  /** Bends the spine sideways and the head back up, and turns the head and the eyes. */
  const poseSpine = () => {
    const { bend, head: back } = ENTRANCE.peek;
    // On the chair the weight goes onto one side, and the spine keeps the head over the seat.
    const sideways = walk.peek * bend + shift * 0.05;
    const yaw = headYaw.at + shaking;
    for (const { bone, name, plain, bent } of bends) {
      // The clip only writes a bone when its value changes, so last frame's turn may still be in it.
      if (bone.quaternion.equals(bent)) bone.quaternion.copy(plain);
      else plain.copy(bone.quaternion);
      if (name in SPINE) {
        swivel(bone, Z, sideways * SPINE[name as keyof typeof SPINE]);
      } else {
        const inHead = name in HEAD;
        const part = name === 'Neck' ? GLANCE.neck : 1 - GLANCE.neck;
        if (inHead) swivel(bone, Z, walk.peek * back * HEAD[name as keyof typeof HEAD]);
        swivel(bone, Y, inHead ? yaw * part : eyes.yaw);
        const facing = walk.yaw + yaw + (inHead ? 0 : eyes.yaw);
        from.set(Math.cos(facing), 0, -Math.sin(facing));
        swivel(bone, from, inHead ? -headPitch.at * part : -eyes.pitch);
      }
      bent.copy(bone.quaternion);
    }
  };

  /** Both feet reach for their place on the ground, on foot and on the chair. */
  const poseLegs = () => {
    const { gait } = ENTRANCE;
    const { sat, stride } = walk;
    legs.forEach(({ thigh, shin, foot, rest, lengths: [a, b], ankle: ankleHeight, flat }, i) => {
      [thigh, shin, foot].forEach((bone, j) => bone.quaternion.copy(rest[j]));
      const side = i ? -1 : 1;
      const spot = SEAT.feet[i];
      const { reach, lift } = step(i);
      const sidle = sidestep(i);
      const beat = i ? 0 : Math.max(0, Math.sin(time * 13)) * tapping;
      thigh.getWorldPosition(hip);
      ankle
        .set(walk.x + sidle.side, ankleHeight + GROUND + walk.air + lift * gait.lift * stride + sidle.lift, walk.z)
        .addScaledVector(across, side * gait.width)
        .addScaledVector(ahead, 0.012 + (reach * stride * gait.step) / 2);
      // The feet stay where they are while the chair turns under it.
      seatFoot
        .set(spot.side, ankleHeight + GROUND, spot.ahead)
        .applyAxisAngle(Y, SEAT.yaw);
      ankle.lerp(seatFoot, sat);
      ankle.y += Math.sin(sat * Math.PI) * 0.012;
      ankle.sub(hip);
      // Two-bone solve, with the knee bending forwards, and up and outwards on the chair.
      const distance = clamp(ankle.length(), Math.abs(a - b) + 1e-3, a + b - 1e-3);
      ankle.normalize();
      const along = (a * a + distance * distance - b * b) / (2 * distance);
      pole.copy(ahead).addScaledVector(Y, 0.75 * sat).addScaledVector(across, side * 0.16 * sat);
      from.copy(pole).addScaledVector(ankle, -pole.dot(ankle)).normalize();
      upper.copy(ankle).multiplyScalar(along).addScaledVector(from, Math.sqrt(Math.max(a * a - along * along, 0)));
      lower.copy(ankle).multiplyScalar(distance).sub(upper).normalize();
      aim(thigh, shin, upper.normalize());
      aim(shin, foot, lower);
      // Flat on the ground. On foot the toes trail as it lifts, and seated they may tap.
      level.setFromAxisAngle(X, lift * 0.45 * stride - beat * 0.3).multiply(flat);
      level.premultiply(turn.setFromAxisAngle(Y, lerp(walk.yaw, SEAT.yaw + spot.turn, sat)));
      shin.getWorldQuaternion(parent).invert();
      foot.quaternion.copy(level.premultiply(parent));
    });
  };

  const poseArms = () => {
    const { gait } = ENTRANCE;
    arms.forEach(({ arm, rest }, i) => {
      for (const [bone, value] of rest) bone.quaternion.copy(value);
      if (walk.stride > 0.01) {
        // Each arm swings against the leg on its own side.
        swivel(arm.upper, across, step(i).reach * gait.arms * walk.stride);
        swivel(arm.lower, across, -gait.elbows * walk.stride);
      }
      if (i && walk.grip > 0) {
        // Holds the chair by the top of its backrest.
        const { height, back } = CHAIR.grip;
        at.set(ride.x - Math.sin(ride.yaw) * back, GROUND + ride.air + height, ride.z - Math.cos(ride.yaw) * back);
        root!.worldToLocal(at).toArray(hold.wrist);
        applyArmGoal(arm, root!, hold, walk.grip);
      }
      if (!i && walk.wave > 0) {
        // From the elbow, so the hand tips over as it goes from side to side.
        const beat = Math.sin((time - ENTRANCE.wave.from) * WAVE.speed);
        const { wrist, fingers } = WAVE.arm;
        hello.wrist[0] = wrist[0] + beat * WAVE.sway;
        hello.wrist[1] = wrist[1] - beat * beat * WAVE.sway * 0.25;
        hello.fingers[0] = fingers[0] + beat * WAVE.tip;
        applyArmGoal(arm, root!, hello, walk.wave);
      }
      const onLap = smoothstep(walk.sat, 0.3, 1);
      if (onLap > 0) applyArmGoal(arm, root!, i ? HANDS.right : HANDS.left, onLap);
    });
  };

  const startHabit = () => {
    habit = pick(lastHabit);
    lastHabit = habit;
    habitTime = 0;
    habitLength = randFloat(...(HABITS[habit].seconds as unknown as [number, number]));
    side = Math.random() < 0.5 ? -1 : 1;
  };
  const endHabit = () => {
    habit = null;
    quiet = randFloat(...(REST as unknown as [number, number]));
  };

  /** What it looks at and how it feels about it, from whatever is going on. */
  const behave = (delta: number) => {
    let visitor = 0;
    let smile = 0.2;
    let brow = 0;
    let open = 0;
    let shake = 0;
    let tap = 0;
    let lean = 0;
    let gaze: readonly number[] = LOOK.ahead;

    if (stage === 'arriving') {
      // A big smile with the wave. On its way round it watches where it goes, and looks up in passing.
      const peeking = walk.peek > 0.3;
      visitor = peeking || (time > ENTRANCE.walk.from && Math.abs(walk.yaw) < 0.9) ? 1 : 0;
      gaze = [0, -0.05];
      brow = peeking ? 0.4 : 0.1;
      smile = peeking ? WAVE.smile : 0.4;
      open = walk.wave * WAVE.open;
    } else if (fretting > 0) {
      fretting -= delta;
      const t = FRET_SECONDS - fretting;
      // A look at the headline, then a shake of the head with the eyes still on it.
      shake = Math.sin((t - 0.5) * 9) * 0.17 * smoothstep(t, 0.5, 0.75) * (1 - smoothstep(t, 1.75, 2.05));
      gaze = t < 1.9 ? LOOK.headline : LOOK.ahead;
      brow = 0.75;
      smile = 0;
    } else if (attending) {
      visitor = 1;
      smile = 0.55;
      brow = 0.12;
    } else if (!still) {
      if (!habit) {
        quiet -= delta;
        if (quiet <= 0) startHabit();
      } else {
        habitTime += delta;
        const u = habitTime / habitLength;
        const envelope = smoothstep(u, 0, 0.2) * (1 - smoothstep(u, 0.72, 1));
        if (habit === 'tap') {
          tap = envelope;
          if (u > 0.15 && u < 0.55) gaze = LOOK.feet;
        } else if (habit === 'visitor') {
          visitor = u < 0.85 ? 1 : 0;
          smile = 0.35;
        } else if (habit === 'photo') {
          if (u < 0.85) gaze = LOOK.photo;
          brow = u > 0.25 && u < 0.85 ? 0.3 : 0;
        } else if (habit === 'around') {
          // One side, a moment straight ahead, the other side, and back.
          const [first, second] = side > 0 ? LOOK.around : [LOOK.around[1], LOOK.around[0]];
          gaze = u < 0.36 ? first : u < 0.48 ? LOOK.ahead : u < 0.84 ? second : LOOK.ahead;
        } else {
          // Onto one side, a small lift, and down again.
          lean = Math.sin(Math.min(u / 0.8, 1) * Math.PI) * side;
        }
        if (u >= 1) endHabit();
      }
    }

    shaking = shake;
    tapping = damp(tapping, tap, 8, delta);
    shift = damp(shift, lean, 7, delta);

    glance(visitor ? [0, 0] : gaze, delta);
    face.aim.head = damp(face.aim.head, visitor, EASE, delta);
    face.aim.eyes = damp(face.aim.eyes, visitor, EASE * 1.6, delta);
    face.mood.smile = damp(face.mood.smile, smile, stage === 'arriving' ? EASE * 1.8 : EASE, delta);
    face.mood.browRaise = damp(face.mood.browRaise, brow, EASE, delta);
    face.mood.share = 0;
    face.smile = face.mood.smile;
    face.mouthOpen = damp(face.mouthOpen, open, EASE * 1.8, delta);
    face.browRaise = face.mood.browRaise;
  };

  /** Where the chair is: behind it on the way, then swung round to stand behind it. */
  const placeChair = (t: number, u: number) => {
    const { chair: fall, tow, turn: swing, drop } = ENTRANCE;
    const landed = clamp((t - fall.to) / 0.26, 0, 1);
    ride.air = drop.height * Math.max(0, 1 - Math.max(0, (t - fall.from) / (fall.to - fall.from)) ** 2) + Math.sin(landed * Math.PI) * fall.bounce;

    const along = u * (trail.length - 1);
    const i = Math.min(Math.floor(along), trail.length - 2);
    at.copy(trail[i]).lerp(trail[i + 1], along - i);
    // Pulled by the backrest, the seat faces away.
    path.getPointAt(u, from);
    to.copy(at).sub(from);
    const away = Math.atan2(to.x, to.z);
    const round = smoothstep(t, swing.from, swing.to);
    if (round > 0) {
      // Round the avatar from its side to its back, and only then close up behind its knees.
      path.getPointAt(1, from);
      const bearing = lerp(away, SEAT.yaw + Math.PI, round);
      const distance = lerp(tow, Math.hypot(from.x, from.z), smoothstep(round, 0.35, 1));
      const settled = smoothstep(round, 0.7, 1);
      at.set(from.x + Math.sin(bearing) * distance, 0, from.z + Math.cos(bearing) * distance).multiplyScalar(1 - settled);
    }
    ride.x = at.x;
    ride.z = at.z;
    ride.yaw = lerp(away, SEAT.yaw, smoothstep(round, 0.05, 0.9));
  };

  /** Where the body is: behind the print, on foot, or on its chair. */
  const place = () => {
    const group = body.current;
    if (!group) return;
    let x = 0;
    let y = -SEAT.sink as number;
    let z = 0;
    let yaw = SEAT.yaw as number;
    let roll = 0;
    let pitch = 0;
    if (stage === 'seated') {
      walk.sat = 1;
      walk.stride = walk.sidle = walk.peek = walk.grip = walk.wave = 0;
      walk.yaw = SEAT.yaw;
      ride.air = 0;
      ride.yaw = yaw;
      // Sitting down pushes the chair back a little, and it rolls into place again.
      const back = still ? 0 : ENTRANCE.roll * Math.sin(Math.min(time * 4.2, Math.PI)) * Math.exp(-time * 1.6);
      ride.x = -Math.sin(SEAT.yaw) * back;
      ride.z = -Math.cos(SEAT.yaw) * back;
      y -= still ? 0 : ENTRANCE.dip * Math.exp(-time * 7) * Math.sin(Math.min(time * 16, Math.PI * 4));
      x = ride.x + shift * 0.012;
      z = ride.z;
      y += Math.abs(shift) * 0.008;
      roll -= shift * 0.055;
    } else {
      const { drop, peek, wave, walk: way, turn: swing, sit, gait } = ENTRANCE;
      const t = stage === 'away' ? 0 : time;
      const u = stroll((t - way.from) / (way.to - way.from));
      const turning = smoothstep(t, swing.from, swing.to - 0.06);
      const onFoot = smoothstep(t, way.from, way.from + 0.16) * (1 - smoothstep(t, way.to - 0.16, way.to));
      // Small steps on the spot while it turns.
      walk.stride = Math.max(onFoot, Math.sin(turning * Math.PI) * 0.45);
      walk.travelled = u * pathLength + turning * gait.step * 2;
      walk.sidle = clamp((t - peek.from) / (peek.held[0] - peek.from), 0, 1) * (1 - clamp((t - peek.held[1]) / (peek.to - peek.held[1]), 0, 1));
      walk.peek = smoothstep(walk.sidle, 0.3, 1);
      walk.wave = smoothstep(t, wave.from, wave.up) * (1 - smoothstep(t, wave.held, wave.to));
      walk.air = drop.height * Math.max(0, 1 - (t / drop.to) ** 2);
      walk.grip = smoothstep(t, way.from - 0.18, way.from) * (1 - smoothstep(t, swing.from + 0.1, swing.from + 0.36));

      // It faces the way it goes, turning into the walk at one end and to the visitor at the other.
      path.getTangentAt(u, ahead);
      const course = Math.atan2(ahead.x, ahead.z);
      walk.yaw = lerp(lerp(SEAT.yaw, course, smoothstep(t, way.from - 0.16, way.from + 0.14)), SEAT.yaw, turning) + walk.peek * peek.turn;
      const sitting = smoothstep(t, sit.from, sit.to);
      walk.sat = sitting;

      path.getPointAt(u, at);
      walk.x = at.x;
      walk.z = at.z;
      const landing = Math.sin(clamp((t - drop.to) / 0.22, 0, 1) * Math.PI) * 0.035;
      const cycle = (walk.travelled / gait.step) * TURN;
      const crouch = gait.crouch + (gait.bob + Math.cos(cycle) * gait.bob * 0.5) * walk.stride;
      // Back first, then down.
      const down = smoothstep(sitting, 0.15, 1);
      // The hips travel between the two feet, then settle over the outer one.
      x = lerp(walk.x, 0, sitting) + (sidestep(0).side + sidestep(1).side) / 2 + walk.peek * peek.shift;
      y = walk.air - (crouch + landing) * (1 - sitting) - SEAT.sink * down;
      z = lerp(walk.z, 0, sitting);
      yaw = walk.yaw;
      roll = walk.peek * peek.lean;
      pitch = gait.lean * onFoot + Math.sin(sitting * Math.PI) * 0.2;
      placeChair(t, u);
    }

    // The photograph hides what is behind it. By the turn the chair is well past its edge, and
    // from there on both stay in front, so the photograph never cuts into the chair again.
    if (screen.current) screen.current.visible = stage === 'away' || (stage === 'arriving' && time < ENTRANCE.turn.from);
    const held = chair.current;
    if (held) {
      held.root.position.set(ride.x, GROUND + ride.air, ride.z);
      held.swivel.rotation.y = ride.yaw;
    }
    const { drop, shadow: strength } = ENTRANCE;
    castShadow(shadow.current, x, z, (stage === 'away' ? 0 : 1 - walk.air / drop.height) * (1 - walk.sat) * strength.figure);
    castShadow(chairShadow.current, ride.x, ride.z, (stage === 'away' ? 0 : 1 - ride.air / drop.height) * strength.chair);

    ahead.set(Math.sin(walk.yaw), 0, Math.cos(walk.yaw));
    across.set(ahead.z, 0, -ahead.x);
    group.position.set(x, y, z);
    group.rotation.set(pitch, yaw, roll, 'ZYX');
    group.updateWorldMatrix(true, true);
  };

  return {
    clips: idle ? [seatedIdle(idle, SEAT.lean)] : [],
    initialClip: 'Idle',
    stance: STANCE,
    gaze: GAZE,
    body,
    screen,
    shadow,
    chairShadow,
    chair,
    attach(avatar) {
      root = avatar;
      legs = SIDES.flatMap((name) => {
        const [thigh, shin, foot] = ['UpperLeg', 'LowerLeg', 'Foot'].map((part) => avatar.getObjectByName(name + part));
        if (!thigh || !shin || !foot) return [];
        avatar.updateWorldMatrix(true, true);
        const [hipAt, kneeAt, ankleAt] = [thigh, shin, foot].map((bone) => avatar.worldToLocal(bone.getWorldPosition(new THREE.Vector3())));
        const flat = avatar.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(foot.getWorldQuaternion(new THREE.Quaternion()));
        return [
          {
            thigh,
            shin,
            foot,
            rest: [thigh, shin, foot].map((bone) => bone.quaternion.clone()),
            lengths: [hipAt.distanceTo(kneeAt), kneeAt.distanceTo(ankleAt)] as [number, number],
            ankle: ankleAt.y,
            flat,
          },
        ];
      });
      bends = [...Object.keys(SPINE), ...Object.keys(HEAD), ...EYES].flatMap((name) => {
        const bone = avatar.getObjectByName(name);
        return bone ? [{ bone, name, plain: bone.quaternion.clone(), bent: new THREE.Quaternion(0, 0, 0, 0) }] : [];
      });
      arms = SIDES.flatMap((name) => {
        const arm = createPoseArm(avatar, name);
        return arm
          ? [{ arm, rest: poseArmBones(arm).map((bone) => [bone, home.get(bone.name) ?? bone.quaternion.clone()] as [THREE.Object3D, THREE.Quaternion]) }]
          : [];
      });
    },
    arrive(withoutMotion, already, onSeated) {
      still = withoutMotion;
      if (stage !== 'away') return;
      const there = withoutMotion || already;
      stage = there ? 'seated' : 'arriving';
      // Long enough ago that the chair has come to rest.
      time = there ? 10 : 0;
      if (there) onSeated();
      else seated = onSeated;
    },
    attend(on) {
      attending = on;
      if (on && habit) endHabit();
    },
    fret() {
      if (stage === 'seated' && fretting <= 0 && !still) fretting = FRET_SECONDS;
    },
    interrupt() {
      habit = null;
      // The reaction has the body to itself for as long as its line is up.
      quiet = LINE_MS / 1000 + Math.random();
      fretting = 0;
    },
    afterMixer(_, delta) {
      time += delta;
      if (stage === 'arriving' && time >= ENTRANCE.sit.to) {
        stage = 'seated';
        time = 0;
        seated?.();
        seated = null;
      }
      place();
      behave(delta);
      if (root) {
        poseSpine();
        poseLegs();
        poseArms();
      }
      return face;
    },
  };
}
