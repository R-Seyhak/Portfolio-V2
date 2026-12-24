import * as THREE from 'three';
import type { GazeSettings } from './avatar.types';

const { damp, clamp, degToRad, radToDeg, smoothstep } = THREE.MathUtils;
const UP = new THREE.Vector3(0, 1, 0);
/** The way the model faces at rest. Checked against its bind pose, where the eyes sit at +Z. */
const FORWARD = new THREE.Vector3(0, 0, 1);

export interface Gaze {
  /** Turns the upper torso, neck and head towards the lens. `weight` runs from 0 to 1. */
  aimHead: (lens: THREE.Vector3, weight: number, delta: number) => void;
  /** Aims both eyes at the lens from their own pivots, on top of wherever the head ended up. */
  aimEyes: (lens: THREE.Vector3, weight: number) => void;
  /** Turns the open palm of the waving right hand up to the lens. */
  aimPalm: (lens: THREE.Vector3, weight: number, delta: number) => void;
  /** How far the worse eye is from the lens, in degrees. */
  error: (lens: THREE.Vector3) => number;
}

/** Each bone's orientation in the model's bind pose, which no clip can have changed. */
function bindRotations(scene: THREE.Object3D) {
  const rotations = new Map<string, THREE.Quaternion>();
  scene.traverse((object) => {
    const { skeleton } = object as THREE.SkinnedMesh;
    if (!skeleton || rotations.size) return;
    const matrix = new THREE.Matrix4();
    skeleton.bones.forEach((bone, i) => {
      const rotation = new THREE.Quaternion();
      matrix.copy(skeleton.boneInverses[i]).invert().decompose(new THREE.Vector3(), rotation, new THREE.Vector3());
      rotations.set(bone.name, rotation);
    });
  });
  return rotations;
}

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const yawOf = (v: THREE.Vector3) => Math.atan2(v.x, v.z);
const pitchOf = (v: THREE.Vector3) => Math.asin(clamp(v.y, -1, 1));

/**
 * Aims the avatar at a point in the world. Everything is measured from the pose the clips
 * just wrote and added on top of it, within each joint's limits. The caller takes the
 * turns back out before the next frame, so nothing builds up.
 *
 * The torso, neck and head follow with some lag, so the clip's own small movements stay
 * alive. The eyes have none and cover what is left, the way eyes do.
 */
export function createGaze(scene: THREE.Object3D, settings: GazeSettings): Gaze | null {
  const bone = (name: string) => scene.getObjectByName(name);
  const [torso, neck, head] = ['UpperChest', 'Neck', 'Head'].map(bone);
  const eyes = ['LeftEye', 'RightEye'].map(bone);
  const [upperArm, foreArm, hand] = ['RightUpperArm', 'RightLowerArm', 'RightHand'].map(bone);
  const fingers = ['Index', 'Middle', 'Ring', 'Little'].map((finger) =>
    ['Proximal', 'Intermediate', 'Distal'].map((joint) => bone(`Right${finger}${joint}`)),
  );
  if (!torso || !neck || !head || !eyes[0] || !eyes[1]) return null;

  const bind = bindRotations(scene);
  const headBind = bind.get('Head') ?? new THREE.Quaternion();
  const headForward = FORWARD.clone().applyQuaternion(headBind.clone().invert());
  const { limits, share, palm } = settings;
  /** Where the painted irises point at rest, in the model's axes. */
  const sight = new THREE.Vector3(0, Math.sin(degToRad(settings.irisUp)), Math.cos(degToRad(settings.irisUp)));
  const eyeRig = eyes.map((eye) => {
    const eyeBind = bind.get(eye!.name) ?? new THREE.Quaternion();
    const rest = headBind.clone().invert().multiply(eyeBind);
    return { eye: eye!, rest, forward: sight.clone().applyQuaternion(eyeBind.clone().invert()) };
  });

  const now = { torso: 0, neckYaw: 0, neckPitch: 0, headYaw: 0, headPitch: 0, twist: 0, lean: 0, bend: 0, open: 0 };
  const limit = (value: number, degrees: number) => clamp(value, -degToRad(degrees), degToRad(degrees));

  /** 1 near the front, 0 far off to one side, so nothing flips round to the other shoulder. */
  const within = (yaw: number, [near, far]: readonly [number, number]) =>
    1 - smoothstep(Math.abs(yaw), degToRad(near), degToRad(far));

  const at = new THREE.Vector3();
  const other = new THREE.Vector3();
  const to = new THREE.Vector3();
  const facing = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const flat = new THREE.Vector3();
  const flatGoal = new THREE.Vector3();
  const world = new THREE.Quaternion();
  const parent = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const goal = new THREE.Quaternion();

  /** Turns a bone around an axis through its own pivot, both given in world space. */
  const turnAround = (target: THREE.Object3D, worldAxis: THREE.Vector3, angle: number) => {
    if (!target.parent || Math.abs(angle) < 1e-5) return;
    target.parent.getWorldQuaternion(parent);
    turn.setFromAxisAngle(worldAxis, angle);
    // World turn, expressed in the parent's space: P^-1 * R * P
    target.quaternion.premultiply(turn.multiply(parent).premultiply(parent.invert()));
  };
  const headFacing = () => facing.copy(headForward).applyQuaternion(head.getWorldQuaternion(world));
  /** Sideways first, then up or down around the axis across the new line of sight. */
  const turnSight = (target: THREE.Object3D, yaw: number, pitch: number) => {
    turnAround(target, UP, yaw);
    headFacing();
    axis.set(facing.z, 0, -facing.x).normalize();
    turnAround(target, axis, -pitch);
  };
  const towards = (from: THREE.Object3D, lens: THREE.Vector3) => to.copy(lens).sub(from.getWorldPosition(at)).normalize();

  const aimHead: Gaze['aimHead'] = (lens, weight, delta) => {
    eyes[0]!.getWorldPosition(at);
    eyes[1]!.getWorldPosition(other);
    to.copy(lens).sub(at.add(other).multiplyScalar(0.5)).normalize();
    headFacing();
    const yaw = wrap(yawOf(to) - yawOf(facing));
    const pitch = pitchOf(to) - pitchOf(facing);
    const reach = weight * within(yaw, settings.giveUp.head);

    const torsoGoal = limit(yaw * share.torso, limits.torso.yaw);
    const neckYaw = limit(yaw * share.neck, limits.neck.yaw);
    const headYaw = limit(yaw - torsoGoal - neckYaw, limits.head.yaw);
    const neckPitch = limit(pitch * share.neckPitch, limits.neck.pitch);
    const headPitch = limit(pitch - neckPitch, limits.head.pitch);
    const ease = (key: keyof typeof now, target: number) => {
      now[key] = damp(now[key], target * reach, settings.speed, delta);
    };
    ease('torso', torsoGoal);
    ease('neckYaw', neckYaw);
    ease('neckPitch', neckPitch);
    ease('headYaw', headYaw);
    ease('headPitch', headPitch);

    turnAround(torso, UP, now.torso);
    turnSight(neck, now.neckYaw, now.neckPitch);
    turnSight(head, now.headYaw, now.headPitch);
  };

  const aimEyes: Gaze['aimEyes'] = (lens, weight) => {
    if (weight < 1e-3) return;
    for (const { eye, rest } of eyeRig) {
      // In the head's space, so the limits are about the socket and not the room.
      towards(eye, lens).applyQuaternion(head.getWorldQuaternion(world).invert()).applyQuaternion(headBind);
      const wanted = yawOf(to);
      const yaw = limit(wanted, limits.eyes.yaw);
      const pitch = limit(pitchOf(to), limits.eyes.pitch);
      const reach = weight * within(wanted, settings.giveUp.eyes);
      to.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
      goal.setFromUnitVectors(sight, to);
      // From the model's axes back to the head bone's
      goal.premultiply(turn.copy(headBind).invert()).multiply(headBind).multiply(rest);
      eye.quaternion.slerp(goal, reach);
    }
  };

  const error: Gaze['error'] = (lens) => {
    let worst = 0;
    for (const { eye, forward } of eyeRig) {
      towards(eye, lens);
      facing.copy(forward).applyQuaternion(eye.getWorldQuaternion(world));
      worst = Math.max(worst, radToDeg(facing.angleTo(to)));
    }
    return worst;
  };

  const aimPalm: Gaze['aimPalm'] = (lens, weight, delta) => {
    if (!foreArm || !hand) return;
    if (weight < 1e-3 && Math.abs(now.twist) + Math.abs(now.lean) + Math.abs(now.bend) + now.open < 1e-4) return;
    const ease = (key: 'twist' | 'lean' | 'bend' | 'open', target: number) => {
      now[key] = damp(now[key], target * weight, palm.speed, delta);
    };

    // Around the line of sight, so on screen the elbow comes up and the hand moves off the face.
    ease('open', 1);
    towards(hand, lens);
    if (upperArm) turnAround(upperArm, to, -degToRad(palm.raise) * now.open);
    turnAround(foreArm, to, degToRad(palm.raise + palm.out) * now.open);

    // The palm is the hand bone's -Z, and the fingers run along +Y.
    towards(hand, lens);
    facing.set(0, 0, -1).applyQuaternion(hand.getWorldQuaternion(world));
    foreArm.getWorldPosition(at);
    axis.copy(hand.getWorldPosition(other)).sub(at).normalize();
    // Sideways: rolling the forearm brings the palm round. The wrist takes half, so
    // neither end wrings the sleeve.
    flat.copy(facing).addScaledVector(axis, -facing.dot(axis)).normalize();
    flatGoal.copy(to).addScaledVector(axis, -to.dot(axis)).normalize();
    ease('twist', limit(Math.atan2(other.crossVectors(flat, flatGoal).dot(axis), flat.dot(flatGoal)), palm.roll));
    turnAround(foreArm, axis, now.twist * 0.5);
    turnAround(hand, axis, now.twist * 0.5);

    // Upwards: the forearm leans back a little and the wrist does the rest.
    hand.getWorldQuaternion(world);
    facing.set(0, 0, -1).applyQuaternion(world);
    axis.set(1, 0, 0).applyQuaternion(world);
    flatGoal.copy(to).addScaledVector(axis, -to.dot(axis)).normalize();
    const tip = Math.atan2(other.crossVectors(facing, flatGoal).dot(axis), facing.dot(flatGoal));
    const lean = limit(tip * palm.leanShare, palm.lean);
    ease('lean', lean);
    ease('bend', limit(tip - lean, palm.wrist));
    turnAround(foreArm, axis, now.lean);
    turnAround(hand, axis, now.bend);

    // Last, the fingers open out of their curl.
    axis.set(1, 0, 0).applyQuaternion(hand.getWorldQuaternion(world));
    for (const joints of fingers) {
      joints.forEach((joint, i) => {
        if (joint) turnAround(joint, axis, degToRad(palm.open[i]) * now.open);
      });
    }
  };

  return { aimHead, aimEyes, aimPalm, error };
}
