import { useCallback, useEffect, useRef, useState } from 'react';
import type { MutableRefObject, RefObject } from 'react';
import { SLEEP } from '../avatar/avatar.config';
import type { AvatarMode, LookTargetRef, RithAvatarHandle } from '../avatar/avatar.types';
import { useAvatarBehavior } from '../avatar/useAvatarBehavior';
import { DESK_GLANCE, DESK_VARIATIONS, GREETING, STANDING_REACTIONS, TIMING } from './studio.config';
import type { GreetingStage } from './studio.config';

/**
 *   working ──4 s in view, or a tap──▶ rising ──▶ greeting ──▶ standing
 *   working ──pointer rests on the avatar──▶ glancing ──▶ working
 *   standing ──tap──▶ a reaction (handled by useAvatarBehavior) ──▶ standing
 *   standing ──30 s still──▶ returning ──▶ working
 *   working ──45 s still, after the greeting──▶ dozing ──▶ asleep
 *   dozing ──any activity──▶ working
 *   asleep ──tap──▶ waking ──▶ working
 *
 * Getting up runs through the stages of the hello, one after the other:
 *
 *   notice ▶ pushBack ▶ stand ▶ approach ▶ eyeContact ▶ wave ▶ afterWave ▶ idle
 *
 * Clips end their own stage. The two moments of eye contact are counted in the frame loop.
 */
export type StudioPhase =
  | 'working'
  | 'glancing'
  | 'rising'
  | 'greeting'
  | 'standing'
  | 'returning'
  | 'dozing'
  | 'asleep'
  | 'waking';

export interface StudioBehavior {
  phase: StudioPhase;
  stage: GreetingStage;
  /** What the standing avatar is doing, for its question marks and bubble. */
  mode: AvatarMode;
  /** True while "Oh, hey!" is on screen. */
  hailing: boolean;
  /** The eyes couldn't reach the camera last time, so the closest comfortable gaze was held. */
  gazeMissed: boolean;
  /** A tap, click or key press on the avatar, the chair or the desk. */
  activate: () => void;
  /** The pointer is resting on the avatar. */
  glance: () => void;
  /** A deliberate action on a prop. It only matters before the first greeting. */
  notice: () => void;
}

/**
 * Runs the avatar's day at the desk. The phase lives in a ref, so a decision never waits
 * for a render, and every step starts from the last one's completion event.
 */
export function useStudioBehavior(
  avatarRef: RefObject<RithAvatarHandle>,
  live: boolean,
  /** On screen, in a visible tab, and past the loading screen. */
  watched: boolean,
  reducedMotion: boolean,
  /** Where the standing avatar looks. The pointer writes it, and so does a look at the desk. */
  lookTarget: LookTargetRef,
  /** The scene reads this every frame, so it changes at once and not with the next render. */
  stageRef: MutableRefObject<GreetingStage>,
): StudioBehavior {
  const [phase, setPhaseState] = useState<StudioPhase>('working');
  const phaseRef = useRef<StudioPhase>('working');
  const [stage, setStageState] = useState<GreetingStage>('working');
  const [hailing, setHailing] = useState(false);
  const [gazeMissed, setGazeMissed] = useState(false);
  /** The hello has started, so neither the timer nor a prop may start another. */
  const greeted = useRef(false);
  const waved = useRef(false);
  const visibleMs = useRef(0);
  const lastActivity = useRef(0);
  const glancedAt = useRef(-Infinity);
  /** Whether the look round has finished, and whether a tap is waiting for it to. */
  const looked = useRef(false);
  const riseAfterGlance = useRef(false);
  /** A press while the hello is ending waits for it instead of being lost. */
  const pressed = useRef(false);
  const variation = useRef(0);
  const timers = useRef(new Set<number>());

  const setStage = useCallback(
    (next: GreetingStage) => {
      stageRef.current = next;
      setStageState(next);
    },
    [stageRef],
  );
  const setPhase = useCallback(
    (next: StudioPhase, nextStage: GreetingStage) => {
      phaseRef.current = next;
      setPhaseState(next);
      setStage(nextStage);
    },
    [setStage],
  );

  const later = useCallback((ms: number, run: () => void) => {
    const id = window.setTimeout(() => {
      timers.current.delete(id);
      run();
    }, ms);
    timers.current.add(id);
    return id;
  }, []);
  useEffect(() => {
    const all = timers.current;
    return () => {
      all.forEach((id) => window.clearTimeout(id));
      all.clear();
    };
  }, []);

  const enter = useCallback(
    (clip: string, onDone?: () => void, loop = false) => avatarRef.current?.enter(clip, { loop, onDone }) ?? false,
    [avatarRef],
  );

  const work = useCallback(() => {
    lastActivity.current = performance.now();
    enter(reducedMotion ? 'SeatedIdle' : 'SeatedTyping', undefined, true);
    setPhase('working', 'working');
  }, [enter, reducedMotion, setPhase]);

  /** Says hello once per visit, whichever way it started. */
  const hail = useCallback(() => {
    if (greeted.current) return;
    greeted.current = true;
    setHailing(true);
    later(TIMING.captionMs, () => setHailing(false));
  }, [later]);

  /**
   * Meets the visitor's eyes, waves, and looks a moment longer. The hand stays down until
   * the first look is over. The wave belongs to the first time only.
   */
  const meet = useCallback(() => {
    const avatar = avatarRef.current;
    if (!avatar) return;
    const { eyeContactDuration, postWaveEyeContactDuration, alignmentTolerance: tolerance, alignmentTimeout: timeout } = GREETING;
    const clip = waved.current ? 'HappyReaction' : 'GreetingWave';
    waved.current = true;
    pressed.current = false;
    setPhase('greeting', 'eyeContact');
    enter('Idle', undefined, true);
    avatar.holdGaze({ seconds: eyeContactDuration, tolerance, timeout }, ({ met, error }) => {
      setGazeMissed(!met);
      if (!met && process.env.NODE_ENV !== 'production') {
        console.warn(`[studio] The avatar's eyes stopped ${error.toFixed(1)}° short of the camera.`);
      }
      setStage('wave');
      enter(clip, () => {
        // The avatar goes back to Idle by itself here.
        setStage('afterWave');
        avatar.holdGaze({ seconds: postWaveEyeContactDuration, tolerance, timeout: 0 }, () => setPhase('standing', 'idle'));
      });
    });
  }, [avatarRef, enter, setPhase, setStage]);

  /** Out of the chair and over to the visitor. */
  const pushBack = useCallback(() => {
    setPhase('rising', 'pushBack');
    hail();
    enter('ChairPushBack', () => {
      setStage('stand');
      enter('StandUp', () => {
        setStage('approach');
        enter('WalkForward', meet);
      });
    });
  }, [enter, hail, meet, setPhase, setStage]);

  const rise = useCallback(() => {
    if (phaseRef.current !== 'working') return;
    if (!enter('SeatedLookAtVisitor', pushBack)) return;
    setPhase('rising', 'notice');
    hail();
  }, [enter, hail, pushBack, setPhase]);

  /** Looks round from the chair, then gets back to it. */
  const lookRound = useCallback(
    (withHello: boolean) => {
      if (phaseRef.current !== 'working') return;
      looked.current = false;
      riseAfterGlance.current = false;
      const started = enter('SeatedLookAtVisitor', () => {
        looked.current = true;
        if (riseAfterGlance.current) {
          riseAfterGlance.current = false;
          pushBack();
          return;
        }
        later(TIMING.glanceHoldMs, () => {
          if (phaseRef.current !== 'glancing') return;
          work();
        });
      });
      if (!started) return;
      glancedAt.current = performance.now();
      setPhase('glancing', 'glance');
      if (withHello) hail();
    },
    [enter, hail, later, pushBack, setPhase, work],
  );

  /** One hello, from the timer, a tap or a prop. Reduced motion keeps it in the chair. */
  const greet = useCallback(() => {
    if (reducedMotion) lookRound(true);
    else rise();
  }, [lookRound, reducedMotion, rise]);

  const rest = useCallback(() => {
    if (phaseRef.current !== 'standing') return false;
    const started = enter('WalkBack', () => enter('SitDown', work));
    if (started) setPhase('returning', 'resting');
    return started;
  }, [enter, setPhase, work]);

  const standing = useAvatarBehavior(avatarRef, live && phase === 'standing', watched, reducedMotion, {
    reactions: STANDING_REACTIONS,
    onRest: rest,
  });

  const activate = useCallback(() => {
    lastActivity.current = performance.now();
    switch (phaseRef.current) {
      case 'working':
        greet();
        break;
      case 'glancing':
        if (reducedMotion) break;
        if (looked.current) pushBack();
        else riseAfterGlance.current = true;
        break;
      case 'standing':
        standing.activate();
        break;
      case 'greeting':
        if (stageRef.current === 'afterWave') pressed.current = true;
        break;
      case 'asleep':
        if (enter('StartledWake', work)) setPhase('waking', 'resting');
        break;
      default:
        // Already on the way somewhere, so a second tap changes nothing.
        break;
    }
  }, [enter, greet, pushBack, reducedMotion, setPhase, stageRef, standing, work]);

  useEffect(() => {
    if (phase !== 'standing' || !pressed.current) return;
    pressed.current = false;
    standing.activate();
  }, [phase, standing]);

  const glance = useCallback(() => {
    if (performance.now() - glancedAt.current < TIMING.glanceCooldownMs) return;
    lookRound(false);
  }, [lookRound]);

  const notice = useCallback(() => {
    if (!greeted.current) greet();
  }, [greet]);

  // Four seconds of being seen. Time off screen or in a hidden tab doesn't count.
  useEffect(() => {
    if (!live || !watched || greeted.current) return;
    const startedAt = performance.now();
    let timer = 0;
    const tryGreeting = () => {
      if (greeted.current) return;
      if (phaseRef.current === 'working') greet();
      else timer = window.setTimeout(tryGreeting, 300);
    };
    timer = window.setTimeout(tryGreeting, Math.max(0, TIMING.greetAfterMs - visibleMs.current));
    return () => {
      window.clearTimeout(timer);
      visibleMs.current += performance.now() - startedAt;
    };
  }, [live, watched, greet]);

  // Little changes at the desk, so the typing never looks like a loop.
  useEffect(() => {
    if (!live || !watched || reducedMotion || phase !== 'working') return;
    let timer = 0;
    const schedule = () => {
      const { variationMinMs, variationMaxMs } = TIMING;
      timer = window.setTimeout(() => {
        const clip = DESK_VARIATIONS[variation.current++ % DESK_VARIATIONS.length];
        const typeAgain = () => enter('SeatedTyping', undefined, true);
        if (clip === 'SeatedIdle') {
          enter(clip, undefined, true);
          timer = window.setTimeout(() => {
            typeAgain();
            schedule();
          }, TIMING.idleLoopMs);
          return;
        }
        enter(clip, () => {
          typeAgain();
          schedule();
        });
      }, variationMinMs + Math.random() * (variationMaxMs - variationMinMs));
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [live, watched, reducedMotion, phase, enter]);

  // Standing about with nobody moving, the avatar looks over at its desk for a moment.
  const { mode } = standing;
  useEffect(() => {
    if (!live || !watched || reducedMotion || phase !== 'standing' || mode !== 'idle') return;
    const target = lookTarget.current;
    const { deskGlanceMinMs, deskGlanceMaxMs, deskGlanceHoldMs } = TIMING;
    const wait = deskGlanceMinMs + Math.random() * (deskGlanceMaxMs - deskGlanceMinMs);
    const since = performance.now();
    let before: { x: number; y: number; active: boolean } | null = null;
    let timer = 0;
    const lookBack = () => {
      // The pointer may have moved meanwhile, and then its place is the newer one.
      if (before && target.x === DESK_GLANCE.x && target.y === DESK_GLANCE.y) Object.assign(target, before);
      before = null;
    };
    const lookOver = () => {
      const left = Math.max(since, lastActivity.current) + wait - performance.now();
      if (left > 0) {
        timer = window.setTimeout(lookOver, left);
        return;
      }
      before = { ...target };
      Object.assign(target, DESK_GLANCE, { active: true });
      timer = window.setTimeout(lookBack, deskGlanceHoldMs);
    };
    timer = window.setTimeout(lookOver, wait);
    return () => {
      window.clearTimeout(timer);
      lookBack();
    };
  }, [live, watched, reducedMotion, phase, mode, lookTarget]);

  // Activity anywhere on the page keeps the avatar awake.
  useEffect(() => {
    if (!live) return;
    let lastX = -1;
    let lastY = -1;
    const note = () => {
      lastActivity.current = performance.now();
      if (phaseRef.current === 'dozing') work();
    };
    const onMove = (event: PointerEvent) => {
      const moved = Math.hypot(event.clientX - lastX, event.clientY - lastY);
      const first = lastX < 0;
      if (!first && moved < SLEEP.moveThresholdPx) return;
      lastX = event.clientX;
      lastY = event.clientY;
      if (!first) note();
    };
    const options = { passive: true, capture: true } as const;
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'touchmove', 'scroll'] as const;
    window.addEventListener('pointermove', onMove, options);
    events.forEach((name) => window.addEventListener(name, note, options));
    return () => {
      window.removeEventListener('pointermove', onMove, options);
      events.forEach((name) => window.removeEventListener(name, note, options));
    };
  }, [live, work]);

  // Nods off once the greeting is long over and nobody has moved for a while.
  useEffect(() => {
    if (!live || !watched || reducedMotion || phase !== 'working') return;
    lastActivity.current = performance.now();
    let timer = 0;
    const check = () => {
      const wait = lastActivity.current + TIMING.sleepAfterMs - performance.now();
      if (!greeted.current || wait > 0) {
        timer = window.setTimeout(check, greeted.current ? wait : 1000);
        return;
      }
      if (enter('SeatedDoze', () => {
        enter('SeatedSleep', undefined, true);
        setPhase('asleep', 'resting');
      })) setPhase('dozing', 'resting');
    };
    check();
    return () => window.clearTimeout(timer);
  }, [live, watched, reducedMotion, phase, enter, setPhase]);

  return { phase, stage, mode: standing.mode, hailing, gazeMissed, activate, glance, notice };
}
