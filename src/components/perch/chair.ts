import * as THREE from 'three';
import { CHAIR } from './perch.config';

export interface PerchChair {
  /** Its place on the ground. */
  root: THREE.Object3D;
  /** The seat and backrest, which turn on the column. Unturned, it faces +z. */
  swivel: THREE.Object3D;
  dispose: () => void;
}

/**
 * A copy of the chair from the hero's studio, which the page has already loaded. The geometry
 * and the baked shading are shared. The colours are its own, because the studio lights its
 * furniture differently, and the studio may have moved its chair by now.
 */
export function createChair(studio: THREE.Object3D): PerchChair | null {
  const root = studio.getObjectByName('Chair')?.clone(true);
  const swivel = root?.getObjectByName('ChairSwivel');
  if (!root || !swivel) return null;
  root.name = 'PerchChair';
  root.position.set(0, 0, 0);
  root.quaternion.identity();
  swivel.quaternion.identity();
  root.getObjectByName('ShadowChair')?.removeFromParent();

  const made: THREE.Material[] = [];
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const { aoMap } = mesh.material as THREE.MeshStandardMaterial;
    const look = CHAIR.looks[mesh.name as keyof typeof CHAIR.looks] ?? CHAIR.looks.ChairArm_1;
    const material = new THREE.MeshStandardMaterial({ ...look, aoMap });
    mesh.material = material;
    mesh.castShadow = mesh.receiveShadow = false;
    made.push(material);
  });
  return { root, swivel, dispose: () => made.forEach((material) => material.dispose()) };
}
