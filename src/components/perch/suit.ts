import * as THREE from 'three';

/** The avatar's one painted material, which covers skin, hair and clothes. */
const PAINTED = 'Character';

/**
 * Puts the suit on a copy of the avatar: its painted material gets the suit's texture, and
 * the collar, tie and lapels join its skeleton. The original keeps its own material, and the
 * geometry stays shared. Call it before the first frame, while the bones are still at rest.
 * Returns a function that takes the suit off again.
 */
export function wearSuit(avatar: THREE.Object3D, parts: THREE.Object3D, texture: THREE.Texture) {
  const undo: (() => void)[] = [];

  avatar.traverse((object) => {
    const mesh = object as THREE.Mesh;
    const material = mesh.material as THREE.MeshStandardMaterial | undefined;
    if (!mesh.isMesh || material?.name !== PAINTED || !material.map) return;
    const painted = material.clone();
    const { map } = material;
    // The same place in the same layout, so only the picture differs.
    const suit = texture.clone();
    suit.flipY = map.flipY;
    suit.colorSpace = map.colorSpace;
    suit.wrapS = map.wrapS;
    suit.wrapT = map.wrapT;
    suit.channel = map.channel;
    suit.offset.copy(map.offset);
    suit.repeat.copy(map.repeat);
    // Smaller copies would mix neighbouring parts of the layout, and draw skin-coloured
    // cracks across the navy at this size. The colours are flat enough to do without them.
    suit.minFilter = THREE.LinearFilter;
    suit.generateMipmaps = false;
    suit.needsUpdate = true;
    painted.map = suit;
    mesh.material = painted;
    undo.push(() => {
      mesh.material = material;
      painted.dispose();
      suit.dispose();
    });
  });

  avatar.updateWorldMatrix(true, true);
  const cuts: THREE.SkinnedMesh[] = [];
  parts.traverse((object) => {
    if ((object as THREE.SkinnedMesh).isSkinnedMesh) cuts.push(object as THREE.SkinnedMesh);
  });
  for (const cut of cuts) {
    const bones = cut.skeleton.bones.map((bone) => avatar.getObjectByName(bone.name));
    if (bones.some((bone) => !bone)) continue;
    const worn = new THREE.SkinnedMesh(cut.geometry, cut.material);
    worn.name = 'Suit';
    worn.frustumCulled = false;
    avatar.add(worn);
    worn.updateWorldMatrix(true, false);
    worn.bind(new THREE.Skeleton(bones as THREE.Bone[]));
    undo.push(() => {
      worn.removeFromParent();
      worn.skeleton.dispose();
    });
  }

  return () => undo.forEach((step) => step());
}
