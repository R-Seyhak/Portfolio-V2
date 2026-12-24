'use client';

import * as THREE from 'three';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { fromLoadingScreen } from '../loader/loaderDownload';
import { useSharedEnvironment } from '../three/StageLighting';
import { createCodeScreen } from './codeScreen';
import { StudioAmbient } from './StudioAmbient';
import type { StudioDirector } from './studioDirector';
import { LIGHTS, SCREEN_IMAGES, SHADOWS, SLEEPING_SCREEN, STUDIO_MODEL_URL, TIMING } from './studio.config';

/** 0 is day and 1 is night. Eased once per frame, and read by everything that reacts to it. */
export type NightRef = MutableRefObject<number>;

const lerp = THREE.MathUtils.lerp;
const material = (object: THREE.Object3D | undefined) =>
  (object as THREE.Mesh | undefined)?.material as THREE.MeshStandardMaterial | undefined;

/** Rolls the brightest values off towards white. Everything below the knee is left alone. */
const softenWhites: THREE.Material['onBeforeCompile'] = (shader) => {
  const knee = LIGHTS.whiteKnee.toFixed(3);
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <tonemapping_fragment>',
    /* glsl */ `
    vec3 over = max(gl_FragColor.rgb - ${knee}, 0.0) / (1.0 - ${knee});
    gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(${knee})) + (1.0 - ${knee}) * (1.0 - exp(-over));
    `,
  );
};

/**
 * Prepares the model once. The room skips the site's tone mapping so its colours stay as
 * painted, and the baked shadows become plain, unlit layers.
 */
function prepareRoom(room: THREE.Object3D) {
  if (room.userData.prepared) return;
  room.userData.prepared = true;
  const done = new Set<THREE.Material>();
  room.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const source = mesh.material as THREE.MeshStandardMaterial;
    if (mesh.name.startsWith('Shadow')) {
      mesh.material = new THREE.MeshBasicMaterial({
        map: source.map,
        // Darker than it was baked. Any lighter, and shadows glow against the dark theme's page.
        color: source.color.clone().multiplyScalar(SHADOWS.bakedTint),
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      });
      mesh.renderOrder = -5;
      return;
    }
    mesh.castShadow = !mesh.name.startsWith('Rug') && !mesh.name.startsWith('Screen');
    mesh.receiveShadow = true;
    if (done.has(source)) return;
    done.add(source);
    source.toneMapped = false;
    // A screen only shows its own picture. Lit as well, it would catch a bright spot from the lamp.
    if (mesh.name.startsWith('Screen')) source.color.set(0);
    else source.onBeforeCompile = softenWhites;
    source.color.multiplyScalar(LIGHTS.roomGain);
    if (source.map) source.map.anisotropy = 8;
  });
}

/** Furniture and props, plus the parts of them that change: screens, lamp and chair. */
export function StudioRoom({
  director,
  night,
  lively,
}: {
  director: StudioDirector;
  night: NightRef;
  /** False for visitors who prefer less motion: the screens and the air stay still. */
  lively: boolean;
}) {
  const { scene: room } = useGLTF(STUDIO_MODEL_URL, false, true);
  const code = useMemo(createCodeScreen, []);
  const clock = useRef({ type: 0, blink: 0, screen: 0, image: 0, fade: 1 });
  const images = useRef<THREE.Texture[]>([]);

  useLayoutEffect(() => {
    prepareRoom(room);
    director.attach(room);
    const screen = material(room.getObjectByName('ScreenRight'));
    if (screen) screen.emissiveMap = code.texture;
  }, [room, director, code]);
  useEffect(() => () => code.dispose(), [code]);

  // The other project screenshots load in the background, one after another.
  useEffect(() => {
    if (!lively) return;
    let alive = true;
    const loader = new THREE.TextureLoader();
    const list = images.current;
    const timer = window.setTimeout(async () => {
      for (const url of SCREEN_IMAGES) {
        const texture = await loader.loadAsync(url).catch(() => null);
        if (!alive) {
          texture?.dispose();
          return;
        }
        if (!texture) continue;
        texture.flipY = false;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        list.push(texture);
      }
    }, 2500);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      list.splice(0).forEach((texture) => texture.dispose());
    };
  }, [lively]);

  const bulb = useMemo(() => material(room.getObjectByName('LampBulb')), [room]);
  const left = useMemo(() => material(room.getObjectByName('ScreenLeft')), [room]);
  const right = useMemo(() => material(room.getObjectByName('ScreenRight')), [room]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    const time = clock.current;
    if (bulb) bulb.emissiveIntensity = lerp(0, 1.9, night.current);

    if (!lively) return;
    if (right) {
      // The code screen dims with its owner asleep, which also leaves the sleep marks readable.
      const goal = director.playing.clip === 'SeatedSleep' ? SLEEPING_SCREEN : 1;
      right.emissiveIntensity = THREE.MathUtils.damp(right.emissiveIntensity, goal, 2.5, delta);
    }
    if (director.playing.clip === 'SeatedTyping') {
      time.type += delta;
      if (time.type > 0.32) {
        time.type = Math.random() * 0.2 - 0.05;
        code.type();
      }
    } else {
      time.blink += delta;
      if (time.blink > 0.55) {
        time.blink = 0;
        code.blink();
      }
    }

    if (!left || images.current.length < 2) return;
    time.screen += delta * 1000;
    if (time.screen > TIMING.screenMs) {
      time.fade = Math.max(0, time.fade - delta * 4);
      if (time.fade === 0) {
        left.emissiveMap = images.current[time.image++ % images.current.length];
        time.screen = 0;
      }
    } else if (time.fade < 1) time.fade = Math.min(1, time.fade + delta * 4);
    left.emissiveIntensity = time.fade;
  });

  return (
    <>
      <primitive object={room} dispose={null} />
      {lively && <StudioAmbient room={room} night={night} />}
    </>
  );
}

/** Day and night for this View only. The page around it never changes. */
export function StudioLighting({ night, isNight, shadows }: { night: NightRef; isNight: boolean; shadows: boolean }) {
  useSharedEnvironment();
  const scene = useThree((state) => state.scene);
  const gl = useThree((state) => state.gl);
  const { scene: room } = useGLTF(STUDIO_MODEL_URL, false, true);
  const ambient = useRef<THREE.AmbientLight>(null);
  const key = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.DirectionalLight>(null);
  const lamp = useRef<THREE.SpotLight>(null);
  const screens = useRef<THREE.PointLight>(null);
  const colors = useMemo(() => {
    const pair = (name: 'ambient' | 'key' | 'fill') =>
      [new THREE.Color(LIGHTS.day[name].color), new THREE.Color(LIGHTS.night[name].color)] as const;
    return { ambient: pair('ambient'), key: pair('key'), fill: pair('fill') };
  }, []);

  useLayoutEffect(() => {
    if (!shadows) return;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;
  }, [gl, shadows]);

  // The lamp's light sits on the bulb, and follows if the lamp is ever posed differently.
  useLayoutEffect(() => {
    const light = lamp.current;
    const from = room.getObjectByName('Anchor_LampLight');
    const to = room.getObjectByName('Anchor_LampTarget');
    if (!light || !from || !to) return;
    room.updateMatrixWorld(true);
    from.getWorldPosition(light.position);
    to.getWorldPosition(light.target.position);
    light.target.updateMatrixWorld();
  }, [room]);

  useFrame((_, delta) => {
    const goal = isNight ? 1 : 0;
    const next = THREE.MathUtils.damp(night.current, goal, LIGHTS.speed, Math.min(delta, 0.1));
    night.current = Math.abs(next - goal) < 0.002 ? goal : next;
    const k = night.current;
    const { day, night: dark } = LIGHTS;
    const set = (light: THREE.Light | null, name: 'ambient' | 'key' | 'fill') => {
      if (!light) return;
      light.intensity = lerp(day[name].intensity, dark[name].intensity, k);
      light.color.lerpColors(colors[name][0], colors[name][1], k);
    };
    set(ambient.current, 'ambient');
    set(key.current, 'key');
    set(fill.current, 'fill');
    if (lamp.current) lamp.current.intensity = lerp(day.lamp, dark.lamp, k);
    if (screens.current) screens.current.intensity = lerp(day.screens, dark.screens, k);
    scene.environmentIntensity = lerp(day.environment, dark.environment, k);
  });

  const [kx, ky, kz] = LIGHTS.keyPosition;
  return (
    <>
      <ambientLight ref={ambient} />
      <directionalLight
        ref={key}
        position={[kx * 1.6, ky * 1.6, kz * 1.6]}
        castShadow={shadows}
        shadow-mapSize={[SHADOWS.mapSize, SHADOWS.mapSize]}
        shadow-radius={SHADOWS.softness}
        shadow-intensity={SHADOWS.opacity}
        shadow-bias={-0.0006}
        shadow-normalBias={0.02}
      >
        <orthographicCamera attach="shadow-camera" args={[-1.9, 1.9, 1.7, -1.5, 0.5, 9]} />
      </directionalLight>
      <directionalLight ref={fill} position={[...LIGHTS.fillPosition]} />
      <spotLight ref={lamp} color={LIGHTS.lampColor} angle={0.95} penumbra={0.85} decay={2} />
      <pointLight ref={screens} color={LIGHTS.screenColor} position={[...LIGHTS.screenPosition]} decay={2} distance={2.6} />
    </>
  );
}

const BACKDROP_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // On the far plane, so it is only ever seen where the room has nothing.
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;
// backdropAt() in studio.config.ts repeats these sums for the labels.
const BACKDROP_FRAGMENT = /* glsl */ `
  uniform float uAlpha;
  uniform vec2 uCenter;
  uniform vec2 uRadius;
  uniform vec2 uTop; // in stage heights: kept clear, then faded in
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    float d = length((vUv - uCenter) / uRadius);
    float a = 1.0 - smoothstep(0.42, 1.0, d);
    a *= smoothstep(uTop.x, uTop.x + uTop.y, 1.0 - vUv.y);
    vec3 color = mix(vec3(0.196, 0.184, 0.231), vec3(0.106, 0.110, 0.165), smoothstep(0.0, 0.85, d));
    gl_FragColor = vec4(color + (hash(gl_FragCoord.xy) - 0.5) / 255.0, a * uAlpha);
  }
`;

/** The dark that gathers around the desk at night. It fades out before it reaches the text or the header. */
export function NightBackdrop({ night, stacked }: { night: NightRef; stacked: boolean }) {
  const height = useThree((state) => state.size.height);
  const mesh = useRef<THREE.Mesh>(null);
  const uniforms = useMemo(
    () => ({
      uAlpha: { value: 0 },
      uCenter: { value: new THREE.Vector2(0.7, 0.52) },
      uRadius: { value: new THREE.Vector2(0.42, 0.72) },
      uTop: { value: new THREE.Vector2(0, 0.1) },
    }),
    [],
  );
  useLayoutEffect(() => {
    const { center, radius } = stacked ? LIGHTS.night.stacked : LIGHTS.night.beside;
    uniforms.uCenter.value.set(center[0], center[1]);
    uniforms.uRadius.value.set(radius[0], radius[1]);
    const { clearPx, fadePx } = LIGHTS.night.header;
    uniforms.uTop.value.set(stacked ? 0 : clearPx / height, fadePx / height);
  }, [stacked, height, uniforms]);
  useFrame(() => {
    uniforms.uAlpha.value = night.current * LIGHTS.night.backdrop;
    if (mesh.current) mesh.current.visible = night.current > 0.001;
  });
  return (
    <mesh ref={mesh} renderOrder={-10} frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        vertexShader={BACKDROP_VERTEX}
        fragmentShader={BACKDROP_FRAGMENT}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

useGLTF.preload(STUDIO_MODEL_URL, false, true, fromLoadingScreen('studio'));
