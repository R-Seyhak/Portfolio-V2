'use client';

import dynamic from 'next/dynamic';
import { Component, useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import { AvatarEffects } from '../avatar/AvatarEffects';
import { ANIMATION, POINTER } from '../avatar/avatar.config';
import type { LookTarget, RithAvatarHandle } from '../avatar/avatar.types';
import { useAvatarDrag } from '../avatar/useAvatarDrag';
import { useInView, usePageVisible } from '../avatar/useInView';
import { usePrefersReducedMotion } from '../avatar/usePrefersReducedMotion';
import { cancelModelDownloads, isSiteRevealed, loaderDone, useSiteRevealed } from '../loader/loaderClient';
import { openProjects } from '../projectLinks';
import { onSceneFailure, requestSceneCanvas, showSceneCanvas, supportsWebGL } from '../three/sceneStore';
import { AVATAR_AREA, CAPTIONS, FRAME, LAMP_HINT, PARTS, PROP_LINKS, STUDIO_FALLBACK, TIMING } from './studio.config';
import type { FrameRect, GreetingStage } from './studio.config';
import { useStudioBehavior } from './useStudioBehavior';

const StudioScene = dynamic(() => import('./StudioScene'), { ssr: false });

type StageState = 'static' | 'loading' | 'live';
interface Hint {
  text: string;
  at: FrameRect;
}

class StudioErrorBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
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

const clampUnit = (value: number) => Math.max(-1, Math.min(1, value));
const percent = (value: number, of: number) => `${((value / of) * 100).toFixed(3)}%`;

/** Places an element over a rectangle of the reference frame. */
const over = ([x, y, width, height]: FrameRect): CSSProperties => ({
  left: percent(x + width / 2, FRAME.width),
  top: percent(y + height / 2, FRAME.height),
  width: percent(width, FRAME.width),
  height: percent(height, FRAME.height),
});

/** The loading screen only waits for the 3D when the visitor lands on the Hero. */
function landsOnHero(stage: HTMLElement | null) {
  if (!stage || (window.location.hash && window.location.hash !== '#home')) return false;
  const rect = stage.getBoundingClientRect();
  return rect.top < window.innerHeight + 400 && rect.bottom > -400;
}

/**
 * The studio behind the Hero's introduction. The still picture is server-rendered, so
 * there is always something at the desk. The 3D takes its place on the seated pose. Links
 * over the props are ordinary links, and work with or without the 3D.
 */
export function StudioStage({ trackRef }: { trackRef: RefObject<HTMLElement> }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<RithAvatarHandle>(null);
  const lookTarget = useRef<LookTarget>({ x: 0, y: 0, active: false });
  const pointer = useRef<LookTarget>({ x: 0, y: 0, active: false });
  const greetingStage = useRef<GreetingStage>('working');

  const [state, setState] = useState<StageState>('static');
  const [isNight, setNight] = useState(false);
  const [hint, setHint] = useState<Hint | null>(null);
  const reducedMotion = usePrefersReducedMotion();
  const pageVisible = usePageVisible();
  const nearView = useInView(stageRef, { rootMargin: '400px' });
  const onScreen = useInView(stageRef);
  const mostlyOnScreen = useInView(stageRef, { threshold: 0.35 });
  const active = onScreen && pageVisible;
  const revealed = useSiteRevealed();
  const { drag, dragging, handlers: dragHandlers } = useAvatarDrag();

  // Nothing behind the loading screen or out of sight counts toward a timer.
  const { phase, stage, mode, hailing, gazeMissed, activate, glance, notice } = useStudioBehavior(
    avatarRef,
    state === 'live',
    mostlyOnScreen && pageVisible && revealed,
    reducedMotion,
    lookTarget,
    greetingStage,
  );
  const standing = phase === 'standing' || phase === 'greeting';

  // ---- loading ------------------------------------------------------------
  const markReady = useCallback(() => {
    setState('live');
    showSceneCanvas();
    loaderDone('code', 'model', 'studio', 'scene');
  }, []);

  // Without 3D, the loading screen waits for the still picture instead.
  const settleOnFallback = useCallback(() => {
    const finish = () => loaderDone('code', 'model', 'studio', 'scene');
    const image = stageRef.current?.querySelector('img');
    if (image) image.decode().then(finish, finish);
    else finish();
  }, []);

  const waitsForStudio = useRef(false);
  useEffect(() => {
    loaderDone('app');
    waitsForStudio.current = !isSiteRevealed() && landsOnHero(stageRef.current);
    if (!waitsForStudio.current) loaderDone('code', 'model', 'studio', 'scene');
  }, []);

  // Behind the loading screen the 3D starts at once. Otherwise it waits for idle time.
  const [shouldMount, setShouldMount] = useState(false);
  const gaveUp = useRef(false);
  useEffect(() => {
    // A direct link to another section can still be scrolling there until the reveal.
    const scrolledNear = nearView && revealed;
    if (shouldMount || gaveUp.current || (!scrolledNear && !waitsForStudio.current)) return;
    if (!supportsWebGL()) {
      gaveUp.current = true;
      cancelModelDownloads(); // No WebGL, so don't spend the visitor's data on the models.
      settleOnFallback();
      return;
    }
    const start = () => {
      setState('loading');
      requestSceneCanvas();
      setShouldMount(true);
    };
    if (waitsForStudio.current) {
      start();
      return;
    }
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(start, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(start, 300);
    return () => clearTimeout(id);
  }, [nearView, revealed, shouldMount, settleOnFallback]);

  const failed = useCallback(() => {
    gaveUp.current = true;
    setShouldMount(false);
    setState('static');
    settleOnFallback();
  }, [settleOnFallback]);

  // If the shared canvas loses WebGL, the Hero returns to its still picture.
  useEffect(() => onSceneFailure(failed), [failed]);

  // ---- marks around the head ----------------------------------------------
  // The head moves with the body here, so the marks are placed again as each one appears.
  const thinking = standing && mode === 'brainLoading';
  const marks = hailing || thinking || phase === 'asleep';
  useEffect(() => {
    const stage = stageRef.current;
    if (state !== 'live' || !marks || !stage) return;
    let frame = 0;
    const place = () => {
      const head = avatarRef.current?.headAnchor();
      if (head) {
        stage.style.setProperty('--av-head-x', `${(head.x * 100).toFixed(2)}%`);
        stage.style.setProperty('--av-head-right', `${(head.right * 100).toFixed(2)}%`);
        stage.style.setProperty('--av-head-top', `${(head.top * 100).toFixed(2)}%`);
      }
    };
    const follow = () => {
      place();
      if (hailing) frame = requestAnimationFrame(follow);
    };
    follow();
    window.addEventListener('resize', place, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', place);
    };
  }, [state, marks, hailing]);

  // ---- pointer ------------------------------------------------------------
  // The standing avatar follows a mouse across the Hero, and the camera leans with it a
  // little. Touch has no cursor to follow.
  useEffect(() => {
    const host = trackRef.current;
    const stage = stageRef.current;
    const target = lookTarget.current;
    const lean = pointer.current;
    if (state !== 'live' || reducedMotion || !host || !stage) {
      target.active = lean.active = false;
      return;
    }
    let frame = 0;
    let clientX = 0;
    let clientY = 0;
    const update = () => {
      frame = 0;
      const rect = stage.getBoundingClientRect();
      const [x, y, width, height] = AVATAR_AREA.standing;
      const box = frameRef.current?.getBoundingClientRect() ?? rect;
      const faceX = box.left + ((x + width / 2) / FRAME.width) * box.width;
      const faceY = box.top + ((y + height * POINTER.faceY) / FRAME.height) * box.height;
      target.x = clampUnit((clientX - faceX) / (window.innerWidth * 0.5));
      target.y = clampUnit((faceY - clientY) / (window.innerHeight * 0.5));
      lean.x = clampUnit(((clientX - rect.left) / rect.width) * 2 - 1);
      lean.y = clampUnit(1 - ((clientY - rect.top) / rect.height) * 2);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      clientX = event.clientX;
      clientY = event.clientY;
      target.active = lean.active = true;
      if (!frame) frame = requestAnimationFrame(update);
    };
    const onLeave = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') target.active = lean.active = false;
    };
    host.addEventListener('pointermove', onMove, { passive: true });
    host.addEventListener('pointerleave', onLeave, { passive: true });
    return () => {
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      cancelAnimationFrame(frame);
      target.active = lean.active = false;
    };
  }, [state, reducedMotion, trackRef]);

  const glanceTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(glanceTimer.current), []);
  const hoverOn = (byMouse: boolean) => {
    if (standing) {
      avatarRef.current?.setMorph('smile', ANIMATION.hoverSmile);
      avatarRef.current?.setHover(true);
      avatarRef.current?.blink();
    } else if (byMouse && phase === 'working') {
      window.clearTimeout(glanceTimer.current);
      glanceTimer.current = window.setTimeout(glance, TIMING.hoverGlanceMs);
    }
  };
  const hoverOff = () => {
    window.clearTimeout(glanceTimer.current);
    avatarRef.current?.setMorph('smile', 0);
    avatarRef.current?.setHover(false);
  };

  // ---- hints ----------------------------------------------------------------
  /** Shows a hint for a mouse or the keyboard. A tap goes straight to the action. */
  const hinted = (text: string, at: FrameRect) => ({
    onPointerEnter: (event: React.PointerEvent) => {
      if (event.pointerType === 'mouse') setHint({ text, at });
    },
    onPointerLeave: () => setHint(null),
    onFocus: (event: React.FocusEvent<HTMLElement>) => {
      if (event.currentTarget.matches(':focus-visible')) setHint({ text, at });
    },
    onBlur: () => setHint(null),
  });

  const live = state === 'live';
  const pressable = live && phase !== 'returning';
  const avatarLabel =
    phase === 'asleep' ? 'Wake up the 3D avatar' : standing ? 'Poke the 3D avatar' : 'Say hello to the 3D avatar';
  const lampHint = isNight ? LAMP_HINT.night : LAMP_HINT.day;

  return (
    <div ref={stageRef} className="st-stage" data-state={state} data-phase={phase} data-stage={stage} data-gaze={gazeMissed ? 'missed' : undefined} data-dragging={dragging || undefined}>
      <div className="st-visual" role="img" aria-label="Rith Seyhak’s 3D avatar at a desk with two monitors, seen from behind">
        <div ref={frameRef} className="st-frame">
          {/* The parent carries the label, so this stays decorative. */}
          <img
            className="st-fallback"
            src={STUDIO_FALLBACK.src}
            width={STUDIO_FALLBACK.width}
            height={STUDIO_FALLBACK.height}
            alt=""
            decoding="async"
            draggable={false}
          />
        </div>
        {shouldMount && (
          <StudioErrorBoundary onError={failed}>
            <StudioScene
              avatarRef={avatarRef}
              frameRef={frameRef}
              active={active || state === 'loading'}
              lookTarget={lookTarget}
              pointer={pointer}
              stage={greetingStage}
              drag={drag}
              isNight={isNight}
              reducedMotion={reducedMotion}
              onReady={markReady}
              onError={failed}
            />
          </StudioErrorBoundary>
        )}
      </div>

      {state === 'loading' && <span className="av-loader" aria-hidden="true" />}

      <div className="st-frame st-props">
        {/* Pointer only: the button on the avatar does the same for the keyboard. */}
        {live && <span className="st-desk" style={over(PARTS.desk)} onClick={activate} aria-hidden="true" />}

        {live && (
          <button
            type="button"
            className="st-spot st-avatar"
            style={over(standing ? AVATAR_AREA.standing : AVATAR_AREA.seated)}
            aria-label={avatarLabel}
            aria-disabled={!pressable || undefined}
            onClick={activate}
            {...(phase === 'standing' ? dragHandlers : {})}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') hoverOn(true);
            }}
            onPointerLeave={(event) => {
              if (event.pointerType === 'mouse') hoverOff();
            }}
            onFocus={(event) => {
              if (event.currentTarget.matches(':focus-visible')) hoverOn(false);
            }}
            onBlur={hoverOff}
          />
        )}

        {PROP_LINKS.map(({ part, href, label, hint: text, project }) => (
          <a
            key={part}
            className="st-spot"
            data-part={part}
            style={over(PARTS[part])}
            href={href}
            aria-label={label}
            onClick={href === '#projects' ? (event) => openProjects(event, project) : undefined}
            {...hinted(text, PARTS[part])}
          />
        ))}
        {live && (
          <button
            type="button"
            className="st-spot"
            data-part="lamp"
            style={over(PARTS.lamp)}
            aria-label="Desk lamp: late-night lighting"
            aria-pressed={isNight}
            onClick={() => {
              setNight((on) => !on);
              setHint(null);
              notice();
            }}
            {...hinted(lampHint, PARTS.lamp)}
          />
        )}
        {hint && (
          <span
            className="st-hint"
            style={{ left: percent(hint.at[0] + hint.at[2] / 2, FRAME.width), top: percent(hint.at[1], FRAME.height) }}
            aria-hidden="true"
          >
            {hint.text}
          </span>
        )}
      </div>

      {live && hailing && <p className="st-hail" aria-hidden="true">{CAPTIONS.greeting}</p>}
      {live && thinking && <p className="st-bubble" aria-hidden="true">{CAPTIONS.thinking}</p>}
      {live && <AvatarEffects mode={phase === 'asleep' ? 'sleeping' : standing ? mode : 'idle'} />}
    </div>
  );
}
