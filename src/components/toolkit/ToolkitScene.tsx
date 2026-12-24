'use client';

import * as THREE from 'three';
import { Component, Suspense, memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MutableRefObject, ReactNode, RefObject } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { SceneView } from '../three/SceneView';
import { useSharedEnvironment } from '../three/StageLighting';
import { ASPECT, FOV, LIGHTS, SWITCH, TILT, TURN, VIEWS, modelUrl } from './toolkit.config';
import type { CategoryId } from './toolkit.data';
import { ToolkitMotion } from './toolkitMotion';
import { createDatabase } from './objects/database';
import { createKeyboard } from './objects/keyboard';
import { createMonitor } from './objects/monitor';
import { createPhone } from './objects/phone';
import { createRack } from './objects/rack';
import { damp } from './objects/toolkitObject';
import type { Hit, Model, ToolkitObject } from './objects/toolkitObject';
import type { ToolkitState } from './useToolkit';

const PAGE_IMAGE = '/toolkit/screens/portfolio.webp';
const RAD = Math.PI / 180;

/** Written by the page and read here every frame, so moving the pointer never renders React. */
export interface ToolkitInput {
  /** Where the pointer is on the stage, from -1 to 1 with up as positive, or null when it's elsewhere. */
  pointer: { x: number; y: number } | null;
  /** Asks the scene what can be pressed at a point of the stage. */
  hit: ((x: number, y: number) => Hit | null) | null;
  /** The technology the callout is about, which changes a little after the pointer's choice. */
  about: string | null;
}

export interface ToolkitSceneProps {
  state: ToolkitState;
  input: MutableRefObject<ToolkitInput>;
  active: boolean;
  /** Set once the section has been reached, which is when the first object comes in. */
  entered: boolean;
  reduced: boolean;
  /** Covers the canvas in the page's own colour, so fading it is how an object appears. */
  veil: RefObject<HTMLElement>;
  /** The objects to load, in order. */
  wanted: readonly CategoryId[];
  onReady: (id: CategoryId) => void;
  /** One object couldn't be loaded. The others carry on. */
  onBroken: (id: CategoryId) => void;
  onStage: (shown: CategoryId, settled: boolean) => void;
  /** Where the callout points, in pixels from the stage's corner. */
  onAnchor: (x: number, y: number) => void;
  onError: () => void;
}

type Register = (id: CategoryId, object: ToolkitObject) => () => void;

function useModel(id: CategoryId) {
  return useGLTF(modelUrl(id), false, true) as unknown as Model;
}

/** Puts a finished object on the stage. It stays there, out of sight, once another takes over. */
function Stand({ id, object, register }: { id: CategoryId; object: ToolkitObject; register: Register }) {
  useEffect(() => register(id, object), [id, object, register]);
  useEffect(() => () => object.dispose?.(), [object]);
  return <primitive object={object.root} dispose={null} />;
}

function Monitor({ register }: { register: Register }) {
  const model = useModel('frontend');
  const page = useLoader(THREE.ImageLoader, PAGE_IMAGE);
  const object = useMemo(() => createMonitor(model, page), [model, page]);
  return <Stand id="frontend" object={object} register={register} />;
}

const made = (id: CategoryId, create: (model: Model) => ToolkitObject) =>
  function Made({ register }: { register: Register }) {
    const model = useModel(id);
    const object = useMemo(() => create(model), [model]);
    return <Stand id={id} object={object} register={register} />;
  };

const OBJECTS: Record<CategoryId, (props: { register: Register }) => JSX.Element> = {
  frontend: Monitor,
  backend: made('backend', createRack),
  mobile: made('mobile', createPhone),
  data: made('data', createDatabase),
  tools: made('tools', createKeyboard),
};

/** Keeps an object that fails to load from taking the rest of the stage with it. */
class ObjectBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The camera is moved so that every object fills the stage alike, whatever its size and the stage's shape. */
function frame(camera: THREE.PerspectiveCamera, id: CategoryId, aspect: number) {
  const view = VIEWS[id];
  const height = view.height * Math.max(1, ASPECT / aspect);
  const distance = height / 2 / Math.tan((FOV * RAD) / 2);
  const tilt = view.elevation * RAD;
  const [x, y, z] = view.target;
  camera.position.set(x, y + Math.sin(tilt) * distance, z + Math.cos(tilt) * distance);
  camera.near = distance / 20;
  camera.far = distance * 5;
  camera.aspect = aspect;
  camera.lookAt(x, y, z);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

function Lights({ shadows, light }: { shadows: boolean; light: RefObject<THREE.DirectionalLight> }) {
  useSharedEnvironment();
  const scene = useThree((state) => state.scene);
  const gl = useThree((state) => state.gl);
  useLayoutEffect(() => {
    scene.environmentIntensity = LIGHTS.environment;
  }, [scene]);
  useLayoutEffect(() => {
    if (!shadows) return;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;
  }, [gl, shadows]);
  const { ambient, key, fill, shadow } = LIGHTS;
  return (
    <>
      <ambientLight color={ambient.color} intensity={ambient.intensity} />
      <directionalLight
        ref={light}
        color={key.color}
        intensity={key.intensity}
        castShadow={shadows}
        shadow-mapSize={[shadow.mapSize, shadow.mapSize]}
        shadow-radius={shadow.softness}
        shadow-intensity={shadow.opacity}
      />
      <directionalLight color={fill.color} intensity={fill.intensity} position={[...fill.from]} />
    </>
  );
}

/** Keeps the light and the reach of its shadow in step with the size of the object. */
function aim(light: THREE.DirectionalLight, id: CategoryId) {
  const { height, target } = VIEWS[id];
  const [x, y, z] = LIGHTS.key.from;
  light.position.set(target[0] + x * height, target[1] + y * height, target[2] + z * height);
  light.target.position.set(...target);
  light.target.updateMatrixWorld();
  const { camera } = light.shadow;
  camera.left = camera.bottom = -height * 0.78;
  camera.right = camera.top = height * 0.78;
  camera.near = height * 0.8;
  camera.far = height * 6;
  camera.updateProjectionMatrix();
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = height * 0.005;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

function Stage({ state, input, entered, reduced, veil, wanted, onReady, onBroken, onStage, onAnchor, shadows }: ToolkitSceneProps & { shadows: boolean }) {
  const set = useThree((three) => three.set);
  const get = useThree((three) => three.get);
  const size = useThree((three) => three.size);
  const [camera] = useState(() => new THREE.PerspectiveCamera(FOV, 1, 0.1, 80));
  const light = useRef<THREE.DirectionalLight>(null);
  const turn = useRef<THREE.Group>(null);
  const lean = useRef<THREE.Group>(null);
  const objects = useRef(new Map<CategoryId, ToolkitObject>());
  const [motion] = useState(() => new ToolkitMotion(state.category));
  const latest = useRef(state);
  latest.current = state;
  const reported = useRef({ shown: '', settled: false, x: NaN, y: NaN, framed: '' });

  useLayoutEffect(() => {
    const previous = get().camera;
    set({ camera });
    return () => set({ camera: previous });
  }, [camera, get, set]);

  const register = useMemo<Register>(
    () => (id, object) => {
      objects.current.set(id, object);
      object.root.visible = false;
      onReady(id);
      return () => {
        if (objects.current.get(id) === object) objects.current.delete(id);
      };
    },
    [onReady],
  );

  useEffect(() => {
    const ray = new THREE.Raycaster();
    const shared = input.current;
    shared.hit = (x, y) => {
      const object = objects.current.get(motion.shown);
      if (!object?.hit || motion.presence < 1 || motion.shown !== latest.current.category) return null;
      ray.setFromCamera(new THREE.Vector2(x, y), camera);
      return object.hit(ray);
    };
    return () => {
      shared.hit = null;
    };
  }, [camera, input, motion]);

  const point = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    const now = latest.current;
    const was = motion.shown;
    motion.step(delta * 1000, now.category, entered && objects.current.has(now.category), reduced);
    const { shown, presence, action, side } = motion;
    const object = objects.current.get(shown);

    const seen = reported.current;
    const framing = `${shown} ${size.width} ${size.height}`;
    if (seen.framed !== framing) {
      seen.framed = framing;
      frame(camera, shown, size.width / size.height);
      if (light.current) aim(light.current, shown);
    }
    if (was !== shown || !object?.root.visible) {
      objects.current.forEach((other, id) => {
        other.root.visible = id === shown;
      });
    }

    const near = smooth(presence);
    if (turn.current) {
      const away = reduced ? 0 : 1 - near;
      const { height, target } = VIEWS[shown];
      turn.current.rotation.y = side * away * TURN[shown] * RAD;
      turn.current.position.x = side * away * SWITCH.slide * height;
      turn.current.scale.setScalar(1 - away * SWITCH.shrink);
      turn.current.position.y = target[1] * away * SWITCH.shrink;
    }
    if (lean.current) {
      // The object leans around its own middle, so it stays where it is in the frame.
      const to = reduced || presence < 1 ? null : input.current.pointer;
      const { rotation, position } = lean.current;
      rotation.y = damp(rotation.y, (to?.x ?? 0) * TILT.yaw * RAD, TILT.speed, delta);
      rotation.x = damp(rotation.x, -(to?.y ?? 0) * TILT.pitch * RAD, TILT.speed, delta);
      const middle = VIEWS[shown].target[1];
      position.set(0, middle - middle * Math.cos(rotation.x), -middle * Math.sin(rotation.x));
    }
    if (veil.current) veil.current.style.opacity = String(1 - smooth(Math.min(1, presence / 0.8)));

    object?.update({
      delta,
      action,
      current: shown === now.category,
      tool: now.tool,
      hover: now.hover,
      preview: now.preview,
      reduced,
    });

    const { settled } = motion;
    if (seen.shown !== shown || seen.settled !== settled) {
      seen.shown = shown;
      seen.settled = settled;
      onStage(shown, settled);
    }
    if (settled && object && lean.current) {
      // Measured as if the object weren't leaning, so the callout keeps still under the pointer.
      object.anchor(input.current.about, point);
      lean.current.worldToLocal(point);
      point.project(camera);
      const x = ((point.x + 1) / 2) * size.width;
      const y = ((1 - point.y) / 2) * size.height;
      if (!(Math.abs(x - seen.x) < 0.4 && Math.abs(y - seen.y) < 0.4)) {
        seen.x = x;
        seen.y = y;
        onAnchor(x, y);
      }
    }
  });

  return (
    <>
      <Lights shadows={shadows} light={light} />
      <group ref={turn}>
        <group ref={lean}>
          {wanted.map((id) => {
            const Thing = OBJECTS[id];
            return (
              <ObjectBoundary key={id} onError={() => onBroken(id)}>
                <Suspense fallback={null}>
                  <Thing register={register} />
                </Suspense>
              </ObjectBoundary>
            );
          })}
        </group>
      </group>
    </>
  );
}

export default memo(function ToolkitScene(props: ToolkitSceneProps) {
  const [shadows] = useState(() => window.innerWidth >= LIGHTS.shadow.minWidthPx);
  return (
    <SceneView id="toolkit" className="tk-view" active={props.active} onError={props.onError} lighting={<></>}>
      <Stage {...props} shadows={shadows} />
    </SceneView>
  );
});
