'use client';

import * as THREE from 'three';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MutableRefObject, Ref, RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import RithAvatar from '../avatar/RithAvatar';
import { DRAG } from '../avatar/avatar.config';
import type { DragTargetRef, LookTargetRef, RithAvatarHandle } from '../avatar/avatar.types';
import { fromLoadingScreen } from '../loader/loaderDownload';
import { SceneView } from '../three/SceneView';
import { StudioAnchors } from './StudioAnchors';
import type { AnchorProbeRef } from './StudioAnchors';
import { NightBackdrop, StudioLighting, StudioRoom } from './StudioRoom';
import type { NightRef } from './StudioRoom';
import { createStudioDirector } from './studioDirector';
import type { StudioDirector } from './studioDirector';
import { CAMERA, FRAME, PARALLAX, SHADOWS, STUDIO_MOTION_URL, TIMING } from './studio.config';
import type { GreetingStage } from './studio.config';

export interface StudioSceneProps {
  avatarRef: Ref<RithAvatarHandle>;
  /** The box that holds the reference frame. Its place in the stage sets the crop. */
  frameRef: RefObject<HTMLElement>;
  /** False while off-screen or in a hidden tab: this View stops drawing and animating. */
  active: boolean;
  /** Pointer position over the Hero, from -1 to 1. */
  lookTarget: LookTargetRef;
  pointer: LookTargetRef;
  /** Where the hello has got to. Written by the behaviour, read every frame. */
  stage: MutableRefObject<GreetingStage>;
  drag: DragTargetRef;
  /** Tells the labels where their objects are. */
  probeRef: AnchorProbeRef;
  isNight: boolean;
  reducedMotion: boolean;
  onReady: () => void;
  onError: () => void;
}

/**
 * The reference camera. It never moves to suit a screen: a differently shaped stage shows
 * a different window onto the same picture, so the perspective is the same everywhere.
 */
function StudioCamera({
  viewRef,
  frameRef,
  pointer,
  still,
}: {
  viewRef: RefObject<HTMLElement>;
  frameRef: RefObject<HTMLElement>;
  pointer: LookTargetRef;
  still: boolean;
}) {
  const set = useThree((state) => state.set);
  const get = useThree((state) => state.get);
  const [camera] = useState(() => {
    const made = new THREE.PerspectiveCamera(CAMERA.fov, FRAME.width / FRAME.height, 0.1, 30);
    made.position.set(...CAMERA.position);
    made.lookAt(...CAMERA.target);
    made.updateMatrixWorld();
    return made;
  });
  const rig = useMemo(() => {
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    return { right, up, home: camera.position.clone(), target: new THREE.Vector3(...CAMERA.target), x: 0, y: 0 };
  }, [camera]);

  useLayoutEffect(() => {
    const previous = get().camera;
    set({ camera });
    return () => set({ camera: previous });
  }, [camera, get, set]);

  useLayoutEffect(() => {
    const view = viewRef.current;
    const frame = frameRef.current;
    if (!view || !frame) return;
    const crop = () => {
      const stage = view.getBoundingClientRect();
      const box = frame.getBoundingClientRect();
      if (!stage.height || !box.height) return;
      const scale = FRAME.height / box.height;
      const aspect = stage.width / stage.height;
      const [width, height] = [stage.width * scale, stage.height * scale];
      const [x, y] = [(stage.left - box.left) * scale, (stage.top - box.top) * scale];
      // The View resets the camera's aspect to the stage's, so the full picture is
      // described at that aspect too, centred on the reference frame.
      const full = FRAME.height * aspect;
      camera.aspect = aspect;
      camera.setViewOffset(full, FRAME.height, x + (full - FRAME.width) / 2, y, width, height);
    };
    crop();
    const observer = new ResizeObserver(crop);
    observer.observe(view);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [camera, frameRef, viewRef]);

  useFrame((_, rawDelta) => {
    if (still) return;
    const delta = Math.min(rawDelta, 1 / 20);
    const { x, y, active } = pointer.current;
    rig.x = THREE.MathUtils.damp(rig.x, active ? x : 0, PARALLAX.speed, delta);
    rig.y = THREE.MathUtils.damp(rig.y, active ? y : 0, PARALLAX.speed, delta);
    camera.position
      .copy(rig.home)
      .addScaledVector(rig.right, rig.x * PARALLAX.x)
      .addScaledVector(rig.up, rig.y * PARALLAX.y);
    camera.lookAt(rig.target);
  });

  return null;
}

/** Turns the standing avatar while it's dragged, and springs it back on release. */
function DragSpring({ drag, director, reducedMotion }: { drag: DragTargetRef; director: StudioDirector; reducedMotion: boolean }) {
  const speed = useRef({ yaw: 0, pitch: 0 });
  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 30);
    const { spin } = director;
    const input = drag.current;
    if (input.active) {
      spin.yaw = THREE.MathUtils.damp(spin.yaw, input.yaw, DRAG.followSpeed, delta);
      spin.pitch = THREE.MathUtils.damp(spin.pitch, input.pitch, DRAG.followSpeed, delta);
      speed.current.yaw = speed.current.pitch = 0;
    } else if (spin.yaw || spin.pitch || speed.current.yaw || speed.current.pitch) {
      const damping = reducedMotion ? DRAG.reducedDamping : DRAG.damping;
      for (const axis of ['yaw', 'pitch'] as const) {
        speed.current[axis] += (-DRAG.stiffness * spin[axis] - damping * speed.current[axis]) * delta;
        spin[axis] += speed.current[axis] * delta;
      }
      const moving = Math.abs(speed.current.yaw) + Math.abs(speed.current.pitch);
      if (Math.abs(spin.yaw) + Math.abs(spin.pitch) < 5e-4 && moving < 5e-3) {
        spin.yaw = spin.pitch = speed.current.yaw = speed.current.pitch = 0;
      }
    }
    input.currentYaw = spin.yaw;
  });
  return null;
}

const FEET = [
  ['LeftFoot', 'LeftToes'],
  ['RightFoot', 'RightToes'],
] as const;
const FOOT = new THREE.Vector3();
const TOES = new THREE.Vector3();
const { sole, pool } = SHADOWS.feet;

/** A dark line of contact under each shoe that fades as the foot lifts, and a soft pool around both. */
function FootShadows({ director }: { director: StudioDirector }) {
  const patches = useRef<(THREE.Mesh | null)[]>([]);
  const wide = useRef<THREE.Mesh>(null);
  const texture = useMemo(() => {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    if (context) {
      const glow = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      glow.addColorStop(0, 'rgba(255,255,255,1)');
      glow.addColorStop(0.45, 'rgba(255,255,255,.55)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = glow;
      context.fillRect(0, 0, size, size);
    }
    return new THREE.CanvasTexture(canvas);
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);

  useFrame(() => {
    const body = director.body.current;
    if (!body) return;
    let grounded = 0;
    const middle = { x: 0, z: 0 };
    FEET.forEach(([foot, tip], i) => {
      const bone = body.getObjectByName(foot);
      const toes = body.getObjectByName(tip);
      const patch = patches.current[i];
      if (!bone || !toes || !patch) return;
      bone.getWorldPosition(FOOT);
      toes.getWorldPosition(TOES);
      const contact = Math.max(0, 1 - Math.max(0, FOOT.y - 0.088) / 0.12);
      // Under the middle of the shoe, and turned the way it points.
      const [x, z] = [(FOOT.x + TOES.x) / 2, (FOOT.z + TOES.z) / 2];
      patch.position.set(x, 0.004, z);
      patch.rotation.z = Math.atan2(TOES.x - FOOT.x, TOES.z - FOOT.z);
      (patch.material as THREE.MeshBasicMaterial).opacity = sole.opacity * contact;
      middle.x += x / 2;
      middle.z += z / 2;
      grounded += contact / 2;
    });
    if (!wide.current) return;
    wide.current.position.set(middle.x, 0.003, middle.z);
    wide.current.rotation.z = 2 * Math.atan2(body.quaternion.y, body.quaternion.w);
    (wide.current.material as THREE.MeshBasicMaterial).opacity = pool.opacity * grounded;
  });

  return (
    <>
      <mesh ref={wide} rotation-x={-Math.PI / 2} renderOrder={-4}>
        <planeGeometry args={[...pool.size]} />
        <meshBasicMaterial map={texture} color={SHADOWS.feet.color} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      {FEET.map(([foot], i) => (
        <mesh
          key={foot}
          ref={(mesh) => {
            patches.current[i] = mesh;
          }}
          rotation-x={-Math.PI / 2}
          renderOrder={-4}
        >
          <planeGeometry args={[...sole.size]} />
          <meshBasicMaterial map={texture} color={SHADOWS.feet.color} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </>
  );
}

function Studio({
  avatarRef,
  active,
  lookTarget,
  stage,
  drag,
  night,
  shadows,
  reducedMotion,
  onReady,
}: Pick<StudioSceneProps, 'avatarRef' | 'active' | 'lookTarget' | 'stage' | 'drag' | 'reducedMotion' | 'onReady'> & {
  night: NightRef;
  shadows: boolean;
}) {
  const { animations } = useGLTF(STUDIO_MOTION_URL, false, true);
  const director = useMemo(
    () => createStudioDirector(animations, reducedMotion ? 'SeatedIdle' : 'SeatedTyping', stage),
    // The first loop is chosen once. Later changes go through the behaviour hook.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [animations],
  );
  const body = useCallback(
    (group: THREE.Group | null) => {
      director.body.current = group;
      if (shadows) {
        group?.traverse((object) => {
          if ((object as THREE.Mesh).isMesh) object.castShadow = object.receiveShadow = true;
        });
      }
    },
    [director, shadows],
  );

  return (
    <>
      <StudioRoom director={director} night={night} lively={!reducedMotion} />
      <DragSpring drag={drag} director={director} reducedMotion={reducedMotion} />
      <group ref={body}>
        <RithAvatar
          ref={avatarRef}
          active={active}
          lookTarget={lookTarget}
          drag={drag}
          reducedMotion={reducedMotion}
          fade={TIMING.crossfade}
          director={director}
          onReady={onReady}
        />
      </group>
      <FootShadows director={director} />
    </>
  );
}

// Memoized so a change of behaviour or a label never re-renders the 3D scene.
export default memo(function StudioScene({
  frameRef,
  active,
  pointer,
  probeRef,
  isNight,
  onError,
  ...studio
}: StudioSceneProps) {
  const viewRef = useRef<HTMLElement>(null);
  const night = useRef(isNight ? 1 : 0);
  const [wide] = useState(() => window.innerWidth >= SHADOWS.minWidthPx);

  return (
    <SceneView
      ref={viewRef}
      id="hero-studio"
      className="av-view"
      active={active}
      onError={onError}
      lighting={<StudioLighting night={night} isNight={isNight} shadows={wide} />}
    >
      <StudioCamera viewRef={viewRef} frameRef={frameRef} pointer={pointer} still={studio.reducedMotion} />
      <NightBackdrop night={night} stacked={!wide} />
      <Studio {...studio} active={active} night={night} shadows={wide} />
      <StudioAnchors probeRef={probeRef} />
    </SceneView>
  );
});

useGLTF.preload(STUDIO_MOTION_URL, false, true, fromLoadingScreen('studio'));
