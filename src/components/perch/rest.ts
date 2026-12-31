import type * as THREE from 'three';

type Placed = [THREE.Object3D, THREE.Vector3, THREE.Quaternion, THREE.Vector3];

/** How each avatar's bones were placed before it first moved. */
const rests = new WeakMap<THREE.Object3D, Placed[]>();

/**
 * Puts the avatar's bones back where they started. The suit is fitted and the legs are
 * measured in that pose, also when the scene is rebuilt around an avatar that is already
 * sitting. The first call must come before the first frame.
 */
export function toRest(avatar: THREE.Object3D) {
  const rest = rests.get(avatar);
  if (rest) {
    for (const [bone, position, turn, scale] of rest) {
      bone.position.copy(position);
      bone.quaternion.copy(turn);
      bone.scale.copy(scale);
    }
    return;
  }
  const placed: Placed[] = [];
  avatar.traverse((object) => {
    if ((object as THREE.Bone).isBone) placed.push([object, object.position.clone(), object.quaternion.clone(), object.scale.clone()]);
  });
  rests.set(avatar, placed);
}
