import * as THREE from 'three';
import { PART_SPEED } from '../toolkit.config';
import { createAction, damp, instanced, lightMaterial, partOf, partsWithTools, prepareModel } from './toolkitObject';
import type { Model, ToolkitObject } from './toolkitObject';

/** How high a key sits, in metres: under the pointer, at the bottom of a press, and while it is chosen. */
const HEIGHT = { hover: 0.0042, pressed: -0.0056, chosen: -0.0026 } as const;
/** Seconds a press stays down before the key settles. */
const PRESS = 0.11;
/** A key also answers this far around itself, which makes up for how small it is on a phone. */
const REACH = 0.023;
const MARK = new THREE.Color('#2f7fe6');

/** 05 Tools: one loose key per tool. Choosing another lets the last one back up. */
export function createKeyboard({ scene: root, animations }: Model): ToolkitObject {
  const fresh = !root.userData.prepared;
  prepareModel(root);
  const play = createAction(root, animations);
  const lift = partOf<THREE.Object3D>(root, 'KeysLift');
  if (fresh) instanced(lift, /^KeyBlank_/);
  const keys = partsWithTools(root).map(({ node, tools: [tool] }) => {
    const n = node.name.split('_')[1];
    const mark = partOf(lift, `KeyMark_${n}`);
    const material = lightMaterial();
    material.color.copy(MARK);
    material.transparent = true;
    mark.material = material;
    mark.castShadow = mark.receiveShadow = false;
    partOf(node, `KeyLogo_${n}`).castShadow = false;
    return { node, tool, mark, material, rest: node.position.y, down: 0, was: false };
  });
  const solid: THREE.Object3D[] = [];
  lift.traverse((part) => {
    if ((part as THREE.Mesh).isMesh && !part.name.startsWith('Shadow_')) solid.push(part);
  });
  const point = new THREE.Vector3();

  return {
    root,
    update({ delta, action, tool, hover, reduced }) {
      play(action);
      for (const key of keys) {
        const picked = key.tool === tool;
        if (picked && !key.was) key.down = PRESS;
        key.was = picked;
        key.down = Math.max(0, key.down - delta);
        const goal = picked ? (key.down > 0 && !reduced ? HEIGHT.pressed : HEIGHT.chosen) : key.tool === hover ? HEIGHT.hover : 0;
        const { position } = key.node;
        const speed = key.down > 0 ? PART_SPEED * 3 : PART_SPEED * 1.3;
        position.y = reduced ? key.rest + goal : damp(position.y, key.rest + goal, speed, delta);
        key.material.opacity = reduced ? Number(picked) : damp(key.material.opacity, picked ? 1 : 0, PART_SPEED, delta);
        key.mark.visible = key.material.opacity > 0.01;
      }
    },
    anchor(tool, out) {
      const key = keys.find((item) => item.tool === tool);
      // The far edge of the key, level with where it rests.
      const { x, z } = (key ?? keys[2]).node.position;
      return lift.localToWorld(out.set(x, (key ?? keys[2]).rest + 0.0075, z - 0.0088));
    },
    hit(ray) {
      const [found] = ray.intersectObjects(solid, false);
      if (!found) return null;
      lift.worldToLocal(point.copy(found.point));
      const distance = ({ node }: (typeof keys)[number]) => Math.hypot(node.position.x - point.x, node.position.z - point.z);
      const [nearest] = [...keys].sort((a, b) => distance(a) - distance(b));
      return distance(nearest) <= REACH ? { tool: nearest.tool } : null;
    },
    dispose: () => keys.forEach(({ material }) => material.dispose()),
  };
}
