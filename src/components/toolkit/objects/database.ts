import * as THREE from 'three';
import { PART_SPEED } from '../toolkit.config';
import { createAction, damp, lightMaterial, partOf, partsWithTools, prepareModel } from './toolkitObject';
import type { Model, ToolkitObject } from './toolkitObject';

const REST = new THREE.Color('#8ba9ce');
const LIT = new THREE.Color('#2f7fe6');
const QUIET = new THREE.Color('#b9c4d0');
/** How far a disc comes forward, in metres. */
const OUT = { hover: 0.018, chosen: 0.05 } as const;

/** 04 Data: the stack parts, and each disc stands for one database. They never touch each other's state. */
export function createDatabase({ scene: root, animations }: Model): ToolkitObject {
  prepareModel(root);
  const play = createAction(root, animations);
  const layers = partsWithTools(root).map(({ node, tools: [tool] }) => {
    const n = node.name.split('_')[1];
    const ring = partOf(node, `DataRing_${n}`);
    const material = lightMaterial();
    material.color.copy(REST);
    ring.material = material;
    ring.castShadow = ring.receiveShadow = false;
    partOf(node, `DataLogo_${n}`).castShadow = false;
    return { node, tool, disc: partOf(node, `DataDisc_${n}`), material };
  });

  return {
    root,
    update({ delta, action, tool, hover, reduced }) {
      play(action);
      const chosen = layers.some((layer) => layer.tool === tool);
      for (const layer of layers) {
        const picked = layer.tool === tool;
        const over = layer.tool === hover;
        const out = picked ? OUT.chosen : over ? OUT.hover : 0;
        // Straight towards the visitor, from a stack that stands a little turned.
        const { position } = layer.node;
        position.z = reduced ? out : damp(position.z, out * action, PART_SPEED * 0.75, delta);
        position.x = position.z * 0.29;
        const goal = picked || over ? LIT : chosen ? QUIET : REST;
        layer.material.color.lerp(goal, reduced ? 1 : 1 - Math.exp(-PART_SPEED * delta));
      }
    },
    anchor(tool, out) {
      const layer = layers.find((item) => item.tool === tool) ?? layers[0];
      // On the light, just before it goes out of sight on the side where the words are.
      const angle = 1.62;
      const { radius, y } = { radius: 0.1635, y: 0.0248 };
      return layer.node.localToWorld(out.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius));
    },
    hit(ray) {
      const [found] = ray.intersectObjects(layers.map((layer) => layer.disc), false);
      const layer = layers.find(({ disc }) => disc === found?.object);
      return layer ? { tool: layer.tool } : null;
    },
    dispose: () => layers.forEach(({ material }) => material.dispose()),
  };
}
