'use client';

import * as THREE from 'three';
import { useLayoutEffect, useMemo } from 'react';
import type { MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { ANNOTATIONS, GLOW, REVEAL } from './annotations.config';
import type { AnnotationId } from './annotations.config';
import { CAMERA } from './studio.config';

/** What the labels need from the 3D scene. The scene fills it in, and empties it when it goes. */
export interface AnchorProbe {
  /**
   * Where an object's anchor is in the stage, from 0 to 1 and from the top left, as the
   * camera sees it now. `atRest` leaves out the camera's lean, for a place that must not
   * depend on the pointer. Null when the anchor is behind the camera.
   */
  locate: (id: AnnotationId, away: boolean, atRest?: boolean) => { x: number; y: number } | null;
  /** Brightens one object and lets go of the last. */
  glow: (id: AnnotationId | null) => void;
  /** Called every frame, after the camera and the avatar have moved and before they are drawn. */
  onFrame: (() => void) | null;
}
export type AnchorProbeRef = MutableRefObject<AnchorProbe | null>;

interface LitMesh {
  mesh: THREE.Mesh;
  source: THREE.MeshStandardMaterial;
  lit: THREE.MeshStandardMaterial;
}
interface Light {
  meshes: LitMesh[];
  level: number;
  goal: number;
}

/**
 * Copies of an object's materials to brighten. Many objects share a material, so the
 * original can't be touched: the mug would light up with the lamp.
 */
function createLight(scene: THREE.Scene, id: AnnotationId): Light {
  const { glow, node } = ANNOTATIONS[id];
  const copies = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const meshes: LitMesh[] = [];
  for (const name of glow ?? [node]) {
    scene.getObjectByName(name)?.traverse((object) => {
      const mesh = object as THREE.Mesh;
      const source = mesh.material as THREE.MeshStandardMaterial;
      if (!mesh.isMesh || !source.isMeshStandardMaterial) return;
      let lit = copies.get(source);
      if (!lit) {
        lit = source.clone();
        // clone() leaves these out, and without them the copy would need a shader of its own.
        lit.onBeforeCompile = source.onBeforeCompile;
        lit.customProgramCacheKey = source.customProgramCacheKey;
        copies.set(source, lit);
      }
      meshes.push({ mesh, source, lit });
    });
  }
  return { meshes, level: 0, goal: 0 };
}

function createProbe(scene: THREE.Scene, currentCamera: () => THREE.Camera) {
  const anchors = new Map<string, THREE.Object3D>();
  const lights = new Map<AnnotationId, Light>();
  const point = new THREE.Vector3();
  const home = new THREE.PerspectiveCamera();
  home.position.set(...CAMERA.position);
  home.lookAt(...CAMERA.target);
  home.updateMatrixWorld();

  const anchorOf = (id: AnnotationId, away: boolean) => {
    const annotation = ANNOTATIONS[id];
    const moved = away && annotation.away?.at ? annotation.away : null;
    const key = moved ? `${id}:away` : id;
    let anchor = anchors.get(key);
    if (!anchor) {
      const carrier = scene.getObjectByName(moved?.node ?? annotation.node);
      if (!carrier) return null;
      anchor = new THREE.Object3D();
      anchor.name = `Anchor_${key}`;
      anchor.position.set(...(moved?.at ?? annotation.at));
      carrier.add(anchor);
      anchors.set(key, anchor);
    }
    return anchor;
  };

  const show = ({ meshes, level }: Light) => {
    const k = level * level * (3 - 2 * level);
    for (const { mesh, source, lit } of meshes) {
      mesh.material = level > 0 ? lit : source;
      if (level <= 0) continue;
      lit.color.copy(source.color).multiplyScalar(1 + GLOW.gain * k);
      // The screens change their picture and their brightness, and the bulb comes on.
      lit.emissiveMap = source.emissiveMap;
      lit.emissiveIntensity = source.emissiveIntensity;
      lit.emissive.copy(source.emissive).multiplyScalar(1 + GLOW.gain * k);
      if (!source.emissiveMap) lit.emissive.addScalar(GLOW.lift * k);
    }
  };

  const probe: AnchorProbe = {
    locate(id, away, atRest = false) {
      const anchor = anchorOf(id, away);
      if (!anchor) return null;
      const camera = currentCamera() as THREE.PerspectiveCamera;
      anchor.updateWorldMatrix(true, false);
      point.setFromMatrixPosition(anchor.matrixWorld);
      let view = camera;
      if (atRest) {
        view = home;
        home.projectionMatrix.copy(camera.projectionMatrix);
      } else camera.updateMatrixWorld();
      point.applyMatrix4(view.matrixWorldInverse);
      if (point.z > -0.05) return null;
      point.applyMatrix4(view.projectionMatrix);
      return { x: (point.x + 1) / 2, y: (1 - point.y) / 2 };
    },
    glow(id) {
      lights.forEach((light) => {
        light.goal = 0;
      });
      if (!id) return;
      let light = lights.get(id);
      if (!light) {
        light = createLight(scene, id);
        lights.set(id, light);
      }
      light.goal = 1;
    },
    onFrame: null,
  };

  return {
    probe,
    update(delta: number) {
      lights.forEach((light) => {
        if (light.level === 0 && light.goal === 0) return;
        const step = (delta * 1000) / (light.goal ? REVEAL.dot : REVEAL.exit);
        light.level = THREE.MathUtils.clamp(light.level + (light.goal ? step : -step), 0, 1);
        show(light);
      });
      probe.onFrame?.();
    },
    dispose() {
      anchors.forEach((anchor) => anchor.removeFromParent());
      anchors.clear();
      lights.forEach((light) => {
        light.level = 0;
        show(light);
        new Set(light.meshes.map(({ lit }) => lit)).forEach((material) => material.dispose());
      });
      lights.clear();
    },
  };
}

/** Points fixed to the objects themselves, and the light on whichever one is labelled. */
export function StudioAnchors({ probeRef }: { probeRef: AnchorProbeRef }) {
  const scene = useThree((state) => state.scene);
  const get = useThree((state) => state.get);
  const tools = useMemo(() => createProbe(scene, () => get().camera), [scene, get]);

  useLayoutEffect(() => {
    probeRef.current = tools.probe;
    return () => {
      tools.dispose();
      if (probeRef.current === tools.probe) probeRef.current = null;
    };
  }, [tools, probeRef]);

  // Between everything that moves (0) and the View that draws it (1), so a dot never trails its object.
  useFrame((_, delta) => tools.update(Math.min(delta, 0.1)), 0.5);
  return null;
}
