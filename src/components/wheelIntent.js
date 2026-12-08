/* ---------------------------------------------------------------------------
   Wheel intent: turns raw wheel events (mouse wheel or trackpad) into
   "move one project" decisions for the pinned Projects timeline.
   Pure logic with no DOM access, so it can be tested on recorded traces.

   One intentional gesture = one step.
   1. Accumulate. Trackpads send many small deltas, so travel adds up across
      the events of a gesture until it reaches `threshold`. Across a pause,
      what a gesture left unfinished fades (it halves every `fade` ms), so
      small movements made close together still add up while stray nudges
      die away. A change of direction starts again from zero.
   2. Absorb the rest. After a step, the remainder of that gesture, including
      trackpad momentum (deltas that keep arriving, ever smaller, after the
      fingers lift), is swallowed. Momentum only ever slows down, so a fresh
      swipe shows up as the speed picking up again after it had eased off.
      Absorbing ends when
        · the speed climbs clearly above its low point (fingers pushing again),
        · the direction reverses, or
        · input pauses: for `gestureGap` ms after separate events such as
          wheel notches, for a second after a stream of momentum. A stream
          that breaks off sooner and resumes is the page having been busy:
          the browser delivers what it missed in one go.
      Pace alone doesn't decide it, because momentum lasts a different time on
      every device. No pause ends a trackpad gesture whose events the browser
      won't let the page cancel: Chrome and Safari start every new swipe with a
      cancelable event. (A mouse wheel keeps one such sequence going for as
      long as it turns, so a notch after a pause still starts a new gesture.)
   3. Pace. Steps are at least `cooldown` ms apart. A gesture that reaches the
      threshold sooner waits and steps when the cooldown ends (see due/flush).

   Speed is travel per `window` ms, averaged from the last event at or before
   the window's start and timed by the events' own time stamps. Events the
   browser delivers late or merged (the page was busy) then read as the same
   speed, not as a sudden push.
   --------------------------------------------------------------------------- */

/** Sensitivity, in CSS px and ms. */
export const WHEEL_TUNING = {
  threshold: 50,    // px of travel in one gesture that means "next project"
  lineHeight: 40,   // px per line for deltaMode 1 (e.g. Firefox mouse wheels)
  gestureGap: 160,  // ms without wheel input that ends a gesture
  fade: 250,        // ms for unfinished travel to halve across a pause
  cooldown: 400,    // ms between steps, so each transition can land
  window: 50,       // ms of travel that makes up one speed sample
  settle: 0.5,      // momentum counts as eased off below this fraction of its peak speed…
  rise: 2,          // …and a speed above `rise` × its low point…
  riseSlack: 2,     // …plus this many px is a new push
};

const STREAM = 40;      // ms: events closer than this are one continuous stream (trackpad)
const CARRY = 1000;     // ms: a stream of momentum that breaks off for less than this carries on
const MAX_SPAN = 1000;  // ms: the longest time a speed sample averages over

/** Whether two deltas are the same size, or one a whole multiple of the other. */
const sameSize = (a, b) => {
  const r = Math.max(a, b) / Math.min(a, b);
  return Math.abs(r - Math.round(r)) < 0.002;
};

/** Wheel deltas in CSS px, whatever unit the browser reported them in. */
export function wheelPixels(e, pageHeight, lineHeight = WHEEL_TUNING.lineHeight) {
  const unit = e.deltaMode === 1 ? lineHeight : e.deltaMode === 2 ? pageHeight : 1;
  return { x: e.deltaX * unit, y: e.deltaY * unit };
}

/**
 * @param {typeof WHEEL_TUNING} [tuning]
 */
export function createWheelIntent(tuning = WHEEL_TUNING) {
  const T = tuning;
  let lastT = -Infinity;      // time of the previous event
  let lastStep = -Infinity;   // time of the previous step, from any input
  let dir = 0;                // direction of the gesture in progress (0: none)
  let owner = 'native';       // who handles that gesture: 'timeline' | 'native'
  let travel = 0;             // px it has moved toward a step
  let prev = 0;               // |delta| of the previous event
  let streak = 0;             // events in a row that came less than STREAM ms apart (a carried gap doesn't break it)
  // [time, |delta|] of this direction's recent events, oldest first. The first
  // is the anchor: the newest event at or before the window's start.
  let recent = [];
  let recentDir = 0;
  let speed = 0;              // px per `window` ms
  // The rest of a gesture that already stepped: its direction, the highest
  // speed since, and the lowest speed after that.
  let coast = null;

  const sample = (t, d, m, dt) => {
    // A new direction starts from an anchor where the previous event was.
    if (d !== recentDir) { recent = [[t - Math.min(dt, MAX_SPAN), 0]]; recentDir = d; }
    recent.push([t, m]);
    const from = t - T.window;
    while (recent.length > 2 && recent[1][0] <= from) recent.shift();
    let sum = 0;
    for (let i = 1; i < recent.length; i++) sum += recent[i][1];
    speed = sum * T.window / Math.min(Math.max(t - recent[0][0], T.window), MAX_SPAN);
  };

  const beginCoast = (d, t) => {
    coast = { dir: d, peak: speed, low: speed };
    dir = d;
    owner = 'timeline';
    travel = 0;
    lastStep = t;
  };

  // Fingers pushing again: the speed had eased well off its peak and now
  // climbs clearly above its low point. Momentum alone never does this.
  const pushesAgain = () => coast.low <= coast.peak * T.settle && speed > coast.low * T.rise + T.riseSlack;

  const follow = () => {
    if (speed >= coast.peak) coast.peak = coast.low = speed;
    else coast.low = Math.min(coast.low, speed);
  };

  return {
    /**
     * Feed one wheel event.
     * @param {number} dy  vertical travel in px; > 0 scrolls down
     * @param {number} t   event time in ms (the event's timeStamp)
     * @param {(dir: number) => boolean} canStep  whether the timeline can move one project that way now
     * @param {boolean} [continues]  the event can't be cancelled, so no gap
     *   before it ends a trackpad gesture (only a new push, a reversal or a
     *   wheel notch does)
     * @returns {'native' | 'hold' | 'step'}  leave the event to the browser,
     *   swallow it, or swallow it and move one project in the direction of dy
     */
    feed(dy, t, canStep, continues = false) {
      const d = Math.sign(dy);
      const m = Math.abs(dy);
      const dt = Math.max(t - lastT, 0);
      // Wheel notches (deltas that reach the threshold on their own, one after
      // another) have no momentum to read: only a pause or a reversal separates them.
      const notches = m >= T.threshold && prev >= T.threshold;
      // A mouse wheel's notches are all one size (or a whole multiple of it, when
      // the browser merged a few); momentum never repeats a delta exactly.
      const wheelTurn = notches && sameSize(m, prev);
      prev = m;
      // Momentum that was streaming before a gap and goes on after it is the
      // same gesture: the page was busy, and the browser merged what it missed.
      // A new swipe after a real pause still shows as the speed climbing again.
      // A notch after a pause is always a new turn of the wheel.
      const carried = coast && d === coast.dir && !wheelTurn && (continues || (streak >= 3 && dt < CARRY));
      let fresh = dt >= T.gestureGap && !carried && (wheelTurn || !continues);   // input paused: that gesture is over
      if (fresh) { coast = null; travel *= 0.5 ** (dt / T.fade); }
      streak = dt < STREAM ? streak + 1 : carried ? streak : 0;
      lastT = t;
      sample(t, d, m, dt);

      if (coast) {
        if (d === coast.dir && (notches || !pushesAgain())) { follow(); return 'hold'; }
        // A new push, or a reversal. A push counts from the travel that showed
        // it (the speed window), never from the momentum absorbed before it.
        travel = d === coast.dir ? Math.max(speed - m, 0) : 0;
        coast = null;
        fresh = true;
      }
      if (fresh || d !== dir) {       // a new gesture, or a change of direction
        if (d !== dir) travel = 0;
        dir = d;
        owner = canStep(d) ? 'timeline' : 'native';
      }
      if (owner === 'native') return 'native';

      travel += m;
      if (travel < T.threshold || t - lastStep < T.cooldown || !canStep(d)) return 'hold';
      beginCoast(d, t);
      return 'step';
    },

    /** When a gesture held back only by the cooldown may step, or null. */
    due() {
      return owner === 'timeline' && !coast && dir && travel >= T.threshold ? lastStep + T.cooldown : null;
    },

    /** Take the step `due` promised. Returns its direction, or 0 if there is none. */
    flush(t, canStep) {
      const at = this.due();
      if (at === null || t < at || !canStep(dir)) return 0;
      const d = dir;
      beginCoast(d, t);
      return d;
    },

    /** Absorb the rest of the gesture in progress, as if it had just stepped
     *  in direction d (the scene caught a gesture that carried in from outside). */
    hold(d, t) { beginCoast(d, t); },

    /** The page is outside the timeline: the gesture in progress is the browser's. */
    release() { coast = null; owner = 'native'; },

    /** Another input (keys, touch) stepped: keep wheel steps a cooldown apart from it. */
    noteStep(t) { lastStep = t; },

    /** Whether the timeline is handling the gesture in progress. */
    owns(t) { return owner === 'timeline' && dir !== 0 && t - lastT < T.gestureGap; },
  };
}
