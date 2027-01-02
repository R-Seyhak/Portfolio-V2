import * as THREE from 'three';
import { PART_SPEED } from '../toolkit.config';
import { VIEW_OF, createMonitorScreen } from '../monitorScreen';
import type { ScreenView } from '../monitorScreen';
import { createAction, damp, litPicture, partOf, prepareModel } from './toolkitObject';
import type { Model, ToolkitObject } from './toolkitObject';

/** How far the added layer floats in front of the page, in metres. */
const LIFT = 0.034;
const PROJECT_IMAGE = '/studio/screens/mlmupc-hrm.webp';
const ASLEEP = new THREE.Color('#1b1d25');
const AWAKE = new THREE.Color('#ffffff');

/** 01 Frontend: turns to the visitor, wakes up and puts this page together. */
export function createMonitor({ scene: root, animations }: Model, page: HTMLImageElement): ToolkitObject {
  prepareModel(root);
  const play = createAction(root, animations);
  const picture = createMonitorScreen(page);
  const screen = partOf(root, 'MonitorScreen');
  const layer = partOf(root, 'MonitorLayer');
  const lit = litPicture(picture.base);
  const added = litPicture(picture.layer, true);
  screen.material = lit;
  layer.material = added;
  for (const mesh of [screen, layer]) mesh.castShadow = mesh.receiveShadow = false;
  layer.renderOrder = 2;
  const flat = layer.position.z;
  const head = partOf<THREE.Object3D>(root, 'MonitorHead');

  let awake = 0;
  /** The view it was last asked for, or undefined until it wakes up. */
  let shown: ScreenView | undefined;
  let asked = false;

  return {
    root,
    update({ delta, action, current, tool, hover, reduced }) {
      play(action);
      const focus = hover ?? tool;
      if (action === 0) {
        awake = 0;
        shown = undefined;
      }
      if (current && action > 0.3) {
        const view = VIEW_OF[focus ?? ''] ?? 'page';
        if (view !== shown) {
          // The page is only put together when the monitor arrives. After that it stays, and views come and go on it.
          if (view === 'page' && shown !== undefined) picture.clear();
          else picture.show(view, reduced);
          shown = view;
        }
        if (view === 'project' && !asked) {
          asked = true;
          new THREE.ImageLoader().loadAsync(PROJECT_IMAGE).then((image) => {
            picture.project = image;
          }, () => undefined);
        }
      }
      if (shown !== undefined) picture.advance(reduced ? 1 : delta);
      awake = reduced ? 1 : damp(awake, shown === undefined ? 0 : 1, 7, delta);
      lit.color.lerpColors(ASLEEP, AWAKE, awake);
      const lifts = shown !== undefined && !['page', 'project'].includes(picture.view);
      const goal = flat + (lifts ? LIFT : 0);
      layer.position.z = reduced ? goal : damp(layer.position.z, goal, PART_SPEED * 0.6, delta);
      layer.visible = lifts;
    },
    anchor: (_, out) => {
      // The lower edge of the frame, near its right corner.
      return head.localToWorld(out.set(0.23, -0.2585, 0.008));
    },
    dispose() {
      picture.dispose();
      lit.dispose();
      added.dispose();
    },
  };
}
