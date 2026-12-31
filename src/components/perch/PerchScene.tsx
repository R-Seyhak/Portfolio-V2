'use client';

import * as THREE from 'three';
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MutableRefObject, RefObject } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import RithAvatar from '../avatar/RithAvatar';
import { MODEL_URL } from '../avatar/avatar.config';
import type { RithAvatarHandle } from '../avatar/avatar.types';
import { STUDIO_MODEL_URL } from '../studio/studio.config';
import { SceneView } from '../three/SceneView';
import { createChair } from './chair';
import { CAMERA, CORNER, FRAME, GROUND, PRINT_AT, SEAT, SUIT, TILT } from './perch.config';
import { createPerchDirector } from './perchDirector';
import type { PerchDirector } from './perchDirector';
import { toRest } from './rest';
import { wearSuit } from './suit';

const { degToRad, radToDeg } = THREE.MathUtils;

/**
 * Looks a little down at the origin. FRAME is a window cut out of a wider picture with the
 * origin at its centre, so it always lands on the same spot of the print, at every size.
 */
function createCamera() {
  const { left, right, top, bottom } = FRAME;
  const width = left + right;
  const height = top + bottom;
  const aspect = width / height;
  const halfHeight = Math.max(top, bottom, left / aspect, right / aspect);
  const halfWidth = halfHeight * aspect;
  const distance = height / (2 * Math.tan(degToRad(CAMERA.fov / 2)));
  const pitch = degToRad(CAMERA.pitch);
  const camera = new THREE.PerspectiveCamera(radToDeg(Math.atan(halfHeight / distance)) * 2, aspect, 1, distance * 2);
  camera.setViewOffset(halfWidth * 2, halfHeight * 2, halfWidth - left, halfHeight - top, width, height);
  camera.position.set(0, Math.sin(pitch) * distance, Math.cos(pitch) * distance);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

/**
 * The photograph's place in the scene: it draws nothing, and hides what is behind it. It
 * stands upright at PRINT_AT, and from the camera it covers exactly the print on the page.
 */
function createScreen(camera: THREE.Camera) {
  const tilt = degToRad(-TILT);
  const up = new THREE.Vector2(-Math.sin(tilt), Math.cos(tilt));
  const reach = 3;
  const { x, y } = CORNER;
  // The print's right and lower edges. Its shoes may show underneath, as they would.
  const corners = [
    [x, y],
    [x + up.x * reach, y + up.y * reach],
    [x + (up.x - up.y) * reach, y + (up.y + up.x) * reach],
    [x - up.y * reach, y + up.x * reach],
  ];
  const points = corners.map(([u, v]) => {
    const ray = new THREE.Vector3(u, v, 0).applyQuaternion(camera.quaternion).sub(camera.position);
    return ray.multiplyScalar((PRINT_AT - camera.position.z) / ray.z).add(camera.position);
  });
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }));
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return mesh;
}

/** A soft round shadow on the ground, `width` by `depth` metres. */
function createShadow(width: number, depth: number) {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = ((i % size) + 0.5) / size - 0.5;
    const y = (Math.floor(i / size) + 0.5) / size - 0.5;
    pixels[i * 4 + 3] = 255 * Math.max(0, 1 - 2 * Math.hypot(x, y)) ** 1.5;
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2), material);
  mesh.visible = false;
  // Under the wheels and the shoes, which are drawn after it.
  mesh.renderOrder = -1;
  return mesh;
}

interface FigureProps {
  avatarRef: RefObject<RithAvatarHandle>;
  /** Hands over the director once it holds the avatar, and null when it lets go. */
  onDirector: (director: PerchDirector | null) => void;
  active: boolean;
  reducedMotion: boolean;
  onReady: () => void;
}

function Figure({ avatarRef, onDirector, active, reducedMotion, onReady }: FigureProps) {
  const { animations } = useGLTF(MODEL_URL, false, true);
  const { scene: parts } = useGLTF(SUIT.parts, false, false);
  const { scene: studio } = useGLTF(STUDIO_MODEL_URL, false, true);
  const texture = useLoader(THREE.TextureLoader, SUIT.texture);
  const director = useMemo(() => createPerchDirector(animations), [animations]);
  const wearer = useRef<THREE.Group>(null);
  const set = useThree((state) => state.set);
  const get = useThree((state) => state.get);
  const [camera] = useState(createCamera);
  const screen = useMemo(() => createScreen(camera), [camera]);
  const shadow = useMemo(() => createShadow(0.62, 0.5), []);
  const chairShadow = useMemo(() => createShadow(0.86, 0.74), []);
  const chair = useMemo(() => createChair(studio), [studio]);

  useLayoutEffect(() => {
    const previous = get().camera;
    set({ camera });
    return () => set({ camera: previous });
  }, [camera, get, set]);

  /** Fits the suit and hands over the director, once for each avatar that turns up in the group. */
  const dressed = useRef<{ avatar: THREE.Object3D; undress: () => void } | null>(null);
  const dress = useCallback(() => {
    const avatar = wearer.current?.children[0]?.children[0];
    if (!avatar || avatar === dressed.current?.avatar) return;
    dressed.current?.undress();
    toRest(avatar);
    director.attach(avatar);
    dressed.current = { avatar, undress: wearSuit(avatar, parts, texture) };
    onDirector(director);
  }, [director, onDirector, parts, texture]);

  // Before the first frame, so the skeleton is still in its rest pose.
  useLayoutEffect(() => {
    dress();
    return () => {
      dressed.current?.undress();
      dressed.current = null;
      onDirector(null);
    };
  }, [dress, onDirector]);
  // The avatar can be replaced inside its group, which no effect here would notice.
  useFrame(dress, -1);

  useLayoutEffect(() => {
    director.chair.current = chair;
    return () => {
      director.chair.current = null;
      chair?.dispose();
    };
  }, [chair, director]);

  useLayoutEffect(
    () => () => {
      screen.geometry.dispose();
      screen.material.dispose();
      for (const { geometry, material } of [shadow, chairShadow]) {
        geometry.dispose();
        material.map?.dispose();
        material.dispose();
      }
    },
    [screen, shadow, chairShadow],
  );

  return (
    <>
      <primitive object={screen} ref={director.screen} />
      <primitive object={shadow} ref={director.shadow} />
      <primitive object={chairShadow} ref={director.chairShadow} />
      {chair && <primitive object={chair.root} />}
      <group ref={director.body as MutableRefObject<THREE.Group>}>
        <group ref={wearer} position={[0, GROUND, -SEAT.depth]}>
          <RithAvatar
            ref={avatarRef}
            asClone
            director={director}
            active={active}
            reducedMotion={reducedMotion}
            onReady={onReady}
          />
        </group>
      </group>
    </>
  );
}

export interface PerchSceneProps extends FigureProps {
  onError: () => void;
}

export default memo(function PerchScene({ onError, ...figure }: PerchSceneProps) {
  return (
    <SceneView id="perch" className="ab-perch-view" active={figure.active} onError={onError}>
      <Figure {...figure} />
    </SceneView>
  );
});
