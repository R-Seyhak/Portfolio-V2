'use client';

import * as THREE from 'three';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { NightRef } from './StudioRoom';
import { AMBIENT } from './studio.config';

const UP = new THREE.Vector3(0, 1, 0);

/** 0 while resting, then up to 1 and back over `on` seconds, once every `every` seconds. */
function spell(time: number, on: number, every: number) {
  const t = time % every;
  return t < on ? Math.sin((t / on) * Math.PI) ** 2 : 0;
}

/** A breath of air through the big plant, now and then. */
function useSway(room: THREE.Object3D) {
  const leaves = useMemo(
    () =>
      (room.getObjectByName('Plant')?.children ?? [])
        .filter((part) => part.name.startsWith('Leaf'))
        .map((part) => {
          // Kept on the object, because a second mount finds the leaf wherever it was left.
          const base = (part.userData.base ??= part.quaternion.clone()) as THREE.Quaternion;
          return { part, base };
        }),
    [room],
  );
  const scratch = useMemo(() => ({ turn: new THREE.Quaternion(), euler: new THREE.Euler() }), []);
  const still = useRef(true);

  useFrame(({ clock }) => {
    const { lean, seconds, every } = AMBIENT.plant;
    const time = clock.elapsedTime;
    const air = spell(time, seconds, every);
    if (!air && still.current) return;
    still.current = !air;
    leaves.forEach(({ part, base }, i) => {
      const drift = air * lean * (0.6 + 0.4 * Math.sin(time * 2.1 + i * 1.7));
      scratch.turn.setFromEuler(scratch.euler.set(drift * 0.5, 0, drift * (i % 2 ? 0.8 : 1)));
      part.quaternion.copy(base).premultiply(scratch.turn);
    });
  });
}

const STEAM_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const STEAM_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uAlpha;
  uniform vec3 uColor;
  varying vec2 vUv;
  // One thread of steam: it wanders more, and spreads, as it rises.
  float thread(float x, float y, float seed, float width) {
    float wander = sin(y * 5.0 - uTime * 1.1 + seed) * 0.16 + sin(y * 11.0 - uTime * 1.7 + seed * 2.3) * 0.05;
    float d = (x - wander * y) / (width * (0.45 + y));
    return exp(-d * d) * (0.62 + 0.38 * sin(y * 7.0 - uTime * 1.5 + seed * 1.9));
  }
  void main() {
    float x = vUv.x - 0.5;
    float y = vUv.y;
    float a = thread(x + 0.07, y, 0.0, 0.12) + 0.8 * thread(x - 0.08, y, 2.6, 0.10);
    a *= smoothstep(0.0, 0.16, y) * (1.0 - smoothstep(0.38, 1.0, y)) * smoothstep(0.5, 0.3, abs(x));
    gl_FragColor = vec4(uColor, min(a, 1.0) * uAlpha);
  }
`;

/** Steam over the mug that rises for a while and then rests. */
function Steam({ room, night }: { room: THREE.Object3D; night: NightRef }) {
  const mesh = useRef<THREE.Mesh>(null);
  const { size, lift, on, off, opacity, color } = AMBIENT.steam;
  const uniforms = useMemo(
    () => ({ uTime: { value: 0 }, uAlpha: { value: 0 }, uColor: { value: new THREE.Color() } }),
    [],
  );
  // Pale steam can't be seen against a white desk, so by day it is a shade darker than the desk.
  const [byDay, byNight] = useMemo(() => [new THREE.Color(color.day), new THREE.Color(color.night)], [color]);
  useLayoutEffect(() => {
    const mug = room.getObjectByName('Mug');
    if (!mesh.current || !mug) return;
    room.updateMatrixWorld(true);
    mug.getWorldPosition(mesh.current.position);
    mesh.current.position.y += lift + size[1] / 2;
  }, [room, lift, size]);

  useFrame(({ clock, camera }) => {
    if (!mesh.current) return;
    const rising = spell(clock.elapsedTime, on, on + off);
    mesh.current.visible = rising > 0.01;
    if (!mesh.current.visible) return;
    uniforms.uTime.value = clock.elapsedTime;
    uniforms.uAlpha.value = rising * THREE.MathUtils.lerp(opacity.day, opacity.night, night.current);
    uniforms.uColor.value.lerpColors(byDay, byNight, night.current);
    // Upright, and turned to the camera
    const { x, z } = mesh.current.position;
    mesh.current.quaternion.setFromAxisAngle(UP, Math.atan2(camera.position.x - x, camera.position.z - z));
  });

  return (
    <mesh ref={mesh} visible={false} renderOrder={6}>
      <planeGeometry args={[...size]} />
      <shaderMaterial
        vertexShader={STEAM_VERTEX}
        fragmentShader={STEAM_FRAGMENT}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

/** Small signs of life. Left out altogether for visitors who prefer less motion. */
export function StudioAmbient({ room, night }: { room: THREE.Object3D; night: NightRef }) {
  useSway(room);
  return <Steam room={room} night={night} />;
}
