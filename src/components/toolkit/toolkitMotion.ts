import { ACTION, SWITCH, SWITCH_REDUCED } from './toolkit.config';
import type { CategoryId } from './toolkit.data';

const towards = (value: number, goal: number, step: number) =>
  value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step);

/**
 * Which object is on the stage, and how far it has got. It is told every frame which one
 * is wanted, so a new choice needs nothing cancelled: an object on its way in turns round
 * where it is, and whatever was chosen last is what arrives.
 */
export class ToolkitMotion {
  shown: CategoryId;
  /** 0 is off the stage and 1 is in place. */
  presence = 0;
  /** 0 is the start of the signature action and 1 is its end. */
  action = 0;
  /** Arrives from one side and leaves by the other. */
  side: 1 | -1 = 1;

  constructor(first: CategoryId) {
    this.shown = first;
  }

  get settled() {
    return this.presence === 1 && this.action === 1;
  }

  step(ms: number, wanted: CategoryId, ready: boolean, reduced: boolean) {
    const time = reduced ? SWITCH_REDUCED : SWITCH;
    if (this.shown !== wanted) {
      if (this.presence === 1) this.side = -1;
      this.presence = towards(this.presence, 0, ms / time.out);
      if (!reduced) this.action = towards(this.action, 0, ms / ACTION.out);
      if (this.presence > 0) return;
      this.shown = wanted;
      this.side = 1;
      this.action = 0;
      return;
    }
    if (!ready) return;
    this.presence = towards(this.presence, 1, ms / time.in);
    if (reduced) this.action = 1;
    else if (this.presence >= ACTION.startsAt) this.action = towards(this.action, 1, ms / ACTION.in[this.shown]);
  }
}
