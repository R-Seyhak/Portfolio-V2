import * as THREE from 'three';
import { PREVIEWS } from '../previews';
import { createAction, damp, partOf, prepareModel } from './toolkitObject';
import type { Model, ToolkitObject } from './toolkitObject';

/** Seconds for one screen to slide over to the next. */
const SLIDE = 0.38;

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const FRAGMENT = /* glsl */ `
  uniform sampler2D uFrom;
  uniform sampler2D uTo;
  uniform float uSlide; // 0 to 1, or 0 to -1 when going back
  uniform float uOn;
  varying vec2 vUv;
  void main() {
    float x = vUv.x + uSlide;
    float next = uSlide >= 0.0 ? step(1.0, x) : step(x, 0.0);
    vec4 from = texture2D(uFrom, vec2(clamp(x, 0.0, 1.0), vUv.y));
    vec4 to = texture2D(uTo, vec2(fract(x), vUv.y));
    vec3 lit = mix(from.rgb, to.rgb, abs(uSlide) > 0.0 ? next : 0.0);
    gl_FragColor = vec4(mix(vec3(0.011, 0.012, 0.018), lit, uOn), 1.0);
    #include <colorspace_fragment>
  }
`;

/** 03 Mobile: turns round to the visitor and lights up. Its screens only change when asked. */
export function createPhone({ scene: root, animations }: Model): ToolkitObject {
  prepareModel(root);
  const play = createAction(root, animations);
  const screen = partOf(root, 'PhoneScreen');
  const body = partOf<THREE.Object3D>(root, 'PhoneBody');
  const lean = partOf<THREE.Object3D>(root, 'PhoneLean');
  // The first screen came with the model.
  const first = (screen.material as THREE.MeshStandardMaterial).emissiveMap ?? (screen.material as THREE.MeshStandardMaterial).map;
  if (first) first.anisotropy = 8;
  const uniforms = {
    uFrom: { value: first },
    uTo: { value: first },
    uSlide: { value: 0 },
    uOn: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, toneMapped: false });
  screen.material = material;
  screen.castShadow = screen.receiveShadow = false;

  const loader = new THREE.TextureLoader();
  const pictures = new Map<number, THREE.Texture | null>([[0, first]]);
  const wanting = new Set<number>();
  const load = (index: number) => {
    if (pictures.has(index) || wanting.has(index)) return;
    wanting.add(index);
    loader.loadAsync(PREVIEWS[index].src).then((texture) => {
      texture.flipY = false;
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      pictures.set(index, texture);
    }, () => wanting.delete(index));
  };

  let shown = 0;
  let sliding = 0;
  let nudge = 0;

  return {
    root,
    update({ delta, action, tool, hover, preview, reduced }) {
      play(action);
      uniforms.uOn.value = reduced ? 1 : damp(uniforms.uOn.value, action > 0.62 ? 1 : 0, 9, delta);
      if (action > 0.5) load((preview + 1) % PREVIEWS.length);
      load(preview);

      const picture = pictures.get(preview);
      if (!sliding && preview !== shown && picture) {
        uniforms.uTo.value = picture;
        const steps = (preview - shown + PREVIEWS.length) % PREVIEWS.length;
        sliding = steps <= PREVIEWS.length / 2 ? 1 : -1;
        shown = preview;
        uniforms.uSlide.value = sliding * 1e-4;
      }
      if (sliding) {
        const slide = uniforms.uSlide;
        const t = Math.min(1, Math.abs(slide.value) + (reduced ? 1 : delta / SLIDE));
        slide.value = t * sliding;
        if (t === 1) {
          uniforms.uFrom.value = uniforms.uTo.value;
          slide.value = 0;
          sliding = 0;
        }
      }
      // A chosen technology brings the phone a little further round.
      nudge = reduced ? 0 : damp(nudge, tool || hover ? 1 : 0, 8, delta);
      lean.rotation.y = nudge * 0.12;
      body.position.z = nudge * 0.004;
    },
    anchor: (_, out) => body.localToWorld(out.set(0.0392, 0.052, 0)),
    hit(ray) {
      return ray.intersectObject(screen, false).length ? { tool: null, next: true } : null;
    },
    dispose() {
      material.dispose();
      pictures.forEach((texture, index) => index && texture?.dispose());
    },
  };
}
