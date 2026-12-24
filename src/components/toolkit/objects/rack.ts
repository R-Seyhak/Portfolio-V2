import * as THREE from 'three';
import { PART_SPEED } from '../toolkit.config';
import { createAction, damp, instanced, lightMaterial, partOf, partsWithTools, prepareModel } from './toolkitObject';
import type { Model, ToolkitObject } from './toolkitObject';

const OFF = new THREE.Color('#7d8795');
const ON = new THREE.Color('#3b86e6');
const BRIGHT = new THREE.Color('#d4e8ff');
/** How far a module comes out of the cabinet, in metres. */
const OUT = { hover: 0.02, chosen: 0.05 } as const;
/** A request and its answer, in seconds: down the frame, across the module, a moment's work, and back. */
const PULSE = { rail: 0.42, module: 0.26, work: 0.2 } as const;
const PULSE_LENGTH = (PULSE.rail + PULSE.module) * 2 + PULSE.work;

const near = (distance: number, reach: number) => Math.max(0, 1 - Math.abs(distance) / reach);

/** 02 Backend: modules slide in, wake up one by one, and answer a request. */
export function createRack({ scene: root, animations }: Model): ToolkitObject {
  const fresh = !root.userData.prepared;
  prepareModel(root);
  const play = createAction(root, animations);
  const lights = lightMaterial();
  const turn = partOf<THREE.Object3D>(root, 'RackTurn');
  const modules = partsWithTools(root).map(({ node, tools }, index) => {
    const leds = fresh ? instanced(node, /^RackLed_/, lights) : (node.userData.leds as THREE.InstancedMesh);
    node.userData.leds = leds;
    const logos = tools.map((tool) => {
      const mesh = node.children.find((child) => child.userData.tool === tool) as THREE.Mesh;
      const material = (mesh.material as THREE.MeshStandardMaterial).clone();
      material.onBeforeCompile = (mesh.material as THREE.Material).onBeforeCompile;
      material.transparent = true;
      mesh.material = material;
      mesh.castShadow = false;
      return { tool, mesh, material };
    });
    return { node, tools, leds, logos, face: partOf(node, `RackFace_${index + 1}`), awake: 0 };
  });
  const rail = fresh ? instanced(turn, /^RackRail_/, lights) : (turn.userData.rail as THREE.InstancedMesh);
  turn.userData.rail = rail;

  const color = new THREE.Color();
  const point = new THREE.Vector3();
  const rowOf = (tool: string | null) => modules.findIndex((unit) => unit.tools.includes(tool ?? ''));
  /** The light on the frame that is level with each module. */
  const stops = modules.map((_, index) => Math.round(((index + 0.5) / modules.length) * (rail.count - 1)));
  let pulse = PULSE_LENGTH;
  let goal = 0;
  let asked: string | null | undefined;

  return {
    root,
    update({ delta, action, current, tool, hover, reduced }) {
      play(action);
      if (action === 0) asked = undefined;
      const chosen = rowOf(tool);
      const over = rowOf(hover);
      if (current && action === 1 && asked !== tool) {
        // Once when it's ready, and again for every technology that is chosen.
        if (tool !== null || asked === undefined) {
          goal = Math.max(0, tool === null ? 1 : chosen);
          pulse = 0;
        }
        asked = tool;
      }
      pulse = reduced ? PULSE_LENGTH : Math.min(PULSE_LENGTH, pulse + delta);

      // Where the light is: along the frame first, then along the module's own row, and back again.
      const back = pulse > PULSE_LENGTH / 2;
      const gone = back ? PULSE_LENGTH - pulse : pulse;
      const running = pulse < PULSE_LENGTH;
      const onRail = Math.min(1, gone / PULSE.rail) * (stops[goal] + 1);
      const onModule = ((gone - PULSE.rail) / PULSE.module) * 6;

      for (let i = 0; i < rail.count; i++) {
        const shine = running && gone < PULSE.rail ? near(i - onRail, 3) : 0;
        rail.setColorAt(i, color.copy(OFF).lerp(ON, 0.32 * action).lerp(BRIGHT, shine));
      }
      if (rail.instanceColor) rail.instanceColor.needsUpdate = true;

      modules.forEach((unit, index) => {
        const { node, leds, logos } = unit;
        const picked = index === chosen;
        const out = picked ? OUT.chosen : index === over ? OUT.hover : 0;
        node.position.z = reduced ? out : damp(node.position.z, out, PART_SPEED * 0.75, delta);
        // The indicators come on once the module is home, from left to right.
        const home = THREE.MathUtils.clamp((action * 30 - (index * 3.6 + 11)) / 4, 0, 1);
        const quiet = chosen >= 0 && !picked && index !== over ? 0.4 : 1;
        unit.awake = reduced ? quiet : damp(unit.awake, quiet, PART_SPEED, delta);
        for (let i = 0; i < leds.count; i++) {
          const lit = THREE.MathUtils.clamp(home * leds.count - i, 0, 1) * unit.awake;
          const shine = running && index === goal && gone >= PULSE.rail ? near(i - onModule, 2) : 0;
          leds.setColorAt(i, color.copy(OFF).lerp(ON, lit).lerp(BRIGHT, shine));
        }
        if (leds.instanceColor) leds.instanceColor.needsUpdate = true;
        // Where two technologies share a module, the other one steps back.
        const focus = picked ? tool : index === over ? hover : null;
        for (const logo of logos) {
          const seen = focus && logo.tool !== focus ? 0.28 : 1;
          logo.material.opacity = reduced ? seen : damp(logo.material.opacity, seen, PART_SPEED, delta);
        }
      });
    },
    anchor(tool, out) {
      const row = rowOf(tool);
      const { node } = modules[row < 0 ? 0 : row];
      return node.localToWorld(out.set(0.197, 0.026, 0.001));
    },
    hit(ray) {
      const [found] = ray.intersectObjects(modules.map((unit) => unit.face), false);
      const unit = modules.find(({ face }) => face === found?.object);
      if (!unit) return null;
      const { x } = unit.node.worldToLocal(point.copy(found.point));
      const [logo] = [...unit.logos].sort((a, b) => Math.abs(a.mesh.position.x - x) - Math.abs(b.mesh.position.x - x));
      return { tool: logo.tool };
    },
    dispose: () => lights.dispose(),
  };
}
