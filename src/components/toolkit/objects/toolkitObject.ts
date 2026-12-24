import * as THREE from 'three';
import { softenWhites } from '../../three/matte';
import { LIGHTS as STUDIO_LIGHTS } from '../../studio/studio.config';
import { LIGHTS } from '../toolkit.config';

/** What an object needs to know to pose itself for one frame. */
export interface Moment {
  /** Seconds since the last frame. */
  delta: number;
  /** How far the signature action is, from 0 to 1. */
  action: number;
  /** Whether it is on the stage and this category is still the chosen one. */
  current: boolean;
  tool: string | null;
  hover: string | null;
  preview: number;
  reduced: boolean;
}

/** What a GLB holds, as far as these objects are concerned. */
export interface Model {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

/** A technology's part, or the phone's screen, which moves on to the next application. */
export type Hit = { tool: string } | { tool: null; next: true };

/** One of the five objects: a Blender model, and how it answers to the visitor. */
export interface ToolkitObject {
  root: THREE.Object3D;
  update: (moment: Moment) => void;
  /** Where a callout points for a technology, or for the whole object. In the model's own space. */
  anchor: (tool: string | null, out: THREE.Vector3) => THREE.Vector3;
  /** What a ray lands on, for objects with parts that can be pressed. */
  hit?: (ray: THREE.Raycaster) => Hit | null;
  dispose?: () => void;
}

export const damp = THREE.MathUtils.damp;

const soft = softenWhites(STUDIO_LIGHTS.whiteKnee);

export const partOf = <T extends THREE.Object3D = THREE.Mesh>(root: THREE.Object3D, name: string) => {
  const part = root.getObjectByName(name);
  if (!part) throw new Error(`The model has no ${name}`);
  return part as T;
};

/** The nodes of a model that build_toolkit.py marked with the technologies they stand for. */
export function partsWithTools(root: THREE.Object3D) {
  const parts: { node: THREE.Object3D; tools: string[] }[] = [];
  root.traverse((node) => {
    if (typeof node.userData.tools === 'string') parts.push({ node, tools: node.userData.tools.split('|') });
  });
  return parts;
}

/** Draws copies of one part in a single call. The model's own meshes give way to it. */
export function instanced(parent: THREE.Object3D, name: RegExp, material?: THREE.Material) {
  const order = (node: THREE.Object3D) => Number(/(\d+)$/.exec(node.name)?.[1] ?? 0);
  const copies = parent.children
    .filter((child): child is THREE.Mesh => (child as THREE.Mesh).isMesh && name.test(child.name))
    .sort((a, b) => order(a) - order(b));
  const [first] = copies;
  if (!first) throw new Error(`${parent.name} has no parts like ${name}`);
  const mesh = new THREE.InstancedMesh(first.geometry, material ?? first.material, copies.length);
  copies.forEach((copy, index) => {
    copy.updateMatrix();
    mesh.setMatrixAt(index, copy.matrix);
    parent.remove(copy);
  });
  mesh.castShadow = first.castShadow;
  mesh.receiveShadow = first.receiveShadow;
  // Its parts move together with their parent, so the bounds of the first frame would go stale.
  mesh.frustumCulled = false;
  parent.add(mesh);
  return mesh;
}

/** A small light: its own colour, whatever falls on it. */
export const lightMaterial = () => new THREE.MeshBasicMaterial({ toneMapped: false });

/**
 * Prepares a model once, the way the studio does: the colours stay as painted, without the
 * site's tone mapping, and the baked pool of shadow becomes a plain, unlit layer.
 */
export function prepareModel(root: THREE.Object3D) {
  if (root.userData.prepared) return;
  root.userData.prepared = true;
  const done = new Set<THREE.Material>();
  root.traverse((part) => {
    const mesh = part as THREE.Mesh;
    if (!mesh.isMesh) return;
    const source = mesh.material as THREE.MeshStandardMaterial;
    if (mesh.name.startsWith('Shadow_')) {
      mesh.material = new THREE.MeshBasicMaterial({
        map: source.map,
        color: source.color.clone().multiplyScalar(0.3),
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      });
      mesh.renderOrder = -5;
      return;
    }
    mesh.castShadow = mesh.receiveShadow = !source.transparent;
    if (done.has(source)) return;
    done.add(source);
    source.toneMapped = false;
    source.onBeforeCompile = soft;
    source.color.multiplyScalar(LIGHTS.gain);
    if (source.map) source.map.anisotropy = 8;
  });
}

/** A picture that is lit from within, whatever the light around it does. */
export function litPicture(texture: THREE.Texture | null, transparent = false) {
  return new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, transparent, depthWrite: !transparent });
}

/** Holds the model's one clip at any point between its first frame and its last. */
export function createAction(root: THREE.Object3D, clips: THREE.AnimationClip[]) {
  const mixer = new THREE.AnimationMixer(root);
  const [clip] = clips;
  const action = clip ? mixer.clipAction(clip) : null;
  if (action) {
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    action.paused = true;
  }
  let at = -1;
  return (share: number) => {
    if (!action || !clip || share === at) return;
    at = share;
    action.time = share * clip.duration;
    mixer.update(0);
  };
}
