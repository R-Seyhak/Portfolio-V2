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
import { ANNOTATIONS, LABEL_DECORATION, OUTLINES } from './annotations.config';
import type { AnnotationId, OutlineName } from './annotations.config';
import { StudioAnnotation } from './StudioAnnotation';
import type { AnnotationHandle } from './StudioAnnotation';
import type { AnchorProbe } from './StudioAnchors';
import { AVATAR_AREA, CAPTIONS, FRAME, PARTS, STUDIO_FALLBACK, TIMING } from './studio.config';
import type { FrameRect, GreetingStage } from './studio.config';
import { useStudioBehavior } from './useStudioBehavior';

const StudioScene = dynamic(() => import('./StudioScene'), { ssr: false });

type StageState = 'static' | 'loading' | 'live';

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

/**
 * Places an element over an object, in the shape of the object. The corners of a slanted
 * screen's box are wall, and pointing at the wall shouldn't light the screen.
 */
function shapedLike(name: OutlineName, grow = 5): CSSProperties {
  const outline = OUTLINES[name];
  const middle = [0, 1].map((axis) => outline.reduce((sum, point) => sum + point[axis], 0) / outline.length);
  const points = outline.map(([x, y]) => {
    const [dx, dy] = [x - middle[0], y - middle[1]];
    const k = 1 + grow / Math.hypot(dx, dy);
    return [middle[0] + dx * k, middle[1] + dy * k];
  });
  const [xs, ys] = [points.map((point) => point[0]), points.map((point) => point[1])];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  const cut = points.map(([x, y]) => `${percent(x - left, width)} ${percent(y - top, height)}`).join(', ');
  return { ...over([left, top, width, height]), '--st-cut': `polygon(${cut})` } as CSSProperties;
}

/** Props that lead somewhere, in the order that Tab visits them. */
const LINKS = (['screenLeft', 'screenRight', 'books', 'pinboard', 'phone', 'controller'] as const).map((id) => ({
  id,
  style: shapedLike(id),
  ...ANNOTATIONS[id],
}));
const LAMP = shapedLike('lamp');
const CHAIR = { seated: shapedLike('chair'), away: shapedLike('chairAway') };
const DECORATION = LABEL_DECORATION ? (['mug', 'plant'] as const).map((id) => ({ id, style: shapedLike(id) })) : [];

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
  const noteRef = useRef<AnnotationHandle>(null);
  const probeRef = useRef<AnchorProbe | null>(null);

  const [state, setState] = useState<StageState>('static');
  const [isNight, setNight] = useState(false);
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

  // ---- labels ---------------------------------------------------------------
  /** Labels an object under the mouse or the keyboard. A tap goes straight to the action. */
  const noted = (id: AnnotationId) => ({
    onPointerEnter: (event: React.PointerEvent) => {
      if (event.pointerType === 'mouse') noteRef.current?.point('pointer', id);
    },
    onPointerLeave: () => noteRef.current?.point('pointer', null),
    onFocus: (event: React.FocusEvent<HTMLElement>) => {
      if (event.currentTarget.matches(':focus-visible')) noteRef.current?.point('focus', id);
    },
    onBlur: () => noteRef.current?.point('focus', null),
  });

  /**
   * A press never leaves focus behind. It used to, and then the next key, even Shift
   * alone, made the browser draw a focus ring around whatever was pressed last.
   */
  const keepFocusOff = (event: React.MouseEvent) => {
    event.preventDefault();
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && stageRef.current?.contains(focused)) focused.blur();
  };

  const live = state === 'live';
  const pressable = live && phase !== 'returning';
  const avatarLabel =
    phase === 'asleep' ? 'Wake up the 3D avatar' : standing ? 'Poke the 3D avatar' : 'Say hello to the 3D avatar';
  const seated = !standing && phase !== 'rising' && phase !== 'returning';
  const body = seated ? 'seated' : phase === 'standing' ? 'away' : 'moving';
  const busy =
    !live || hailing || dragging || phase === 'waking' || body === 'moving' || (phase === 'standing' && mode !== 'idle');
  const avatarNote = noted('avatar');

  // From here on, labels show where the keyboard is. A link can have its focus already.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    const focused = stageRef.current?.querySelector<HTMLElement>('a.st-spot:focus-visible');
    if (focused) noteRef.current?.point('focus', focused.dataset.part as AnnotationId);
  }, []);

  return (
    <div ref={stageRef} className="st-stage" data-state={state} data-phase={phase} data-stage={stage} data-gaze={gazeMissed ? 'missed' : undefined} data-dragging={dragging || undefined} data-ready={ready || undefined}>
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
              probeRef={probeRef}
              isNight={isNight}
              reducedMotion={reducedMotion}
              onReady={markReady}
              onError={failed}
            />
          </StudioErrorBoundary>
        )}
      </div>

      {state === 'loading' && <span className="av-loader" aria-hidden="true" />}

      <div className="st-frame st-props" onMouseDown={keepFocusOff}>
        {/* Pointer only: the button on the avatar does the same for the keyboard. */}
        {live && <span className="st-desk" style={over(PARTS.desk)} onClick={activate} aria-hidden="true" />}
        {live && body !== 'moving' && (
          <span className="st-desk st-chair" style={CHAIR[body]} onClick={activate} aria-hidden="true" {...noted('chair')} />
        )}
        {DECORATION.map(({ id, style }) => (
          <span key={id} className="st-desk st-chair" data-part={id} style={style} aria-hidden="true" {...noted(id)} />
        ))}

        {live && (
          <button
            type="button"
            className="st-spot st-avatar"
            style={over(standing ? AVATAR_AREA.standing : AVATAR_AREA.seated)}
            aria-label={`${ANNOTATIONS.avatar.name} ${avatarLabel}`}
            aria-disabled={!pressable || undefined}
            onClick={activate}
            {...(phase === 'standing' ? dragHandlers : {})}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') hoverOn(true);
              avatarNote.onPointerEnter(event);
            }}
            onPointerLeave={(event) => {
              if (event.pointerType === 'mouse') hoverOff();
              avatarNote.onPointerLeave();
            }}
            onFocus={(event) => {
              if (event.currentTarget.matches(':focus-visible')) hoverOn(false);
              avatarNote.onFocus(event);
            }}
            onBlur={() => {
              hoverOff();
              avatarNote.onBlur();
            }}
          />
        )}

        {LINKS.map(({ id, style, href, name, project }) => (
          <a
            key={id}
            className="st-spot"
            data-part={id}
            style={style}
            href={href}
            aria-label={name}
            onClick={href === '#projects' ? (event) => openProjects(event, project) : undefined}
            {...noted(id)}
          />
        ))}
        {live && (
          <button
            type="button"
            className="st-spot"
            data-part="lamp"
            style={LAMP}
            aria-label={ANNOTATIONS.lamp.name}
            aria-pressed={isNight}
            onClick={() => {
              setNight((on) => !on);
              notice();
            }}
            {...noted('lamp')}
          />
        )}
      </div>
      <StudioAnnotation
        ref={noteRef}
        stageRef={stageRef}
        frameRef={frameRef}
        probeRef={probeRef}
        live={live}
        active={active && revealed}
        body={body}
        busy={busy}
        night={isNight}
        reducedMotion={reducedMotion}
      />

      {live && hailing && <p className="st-hail" aria-hidden="true">{CAPTIONS.greeting}</p>}
      {live && thinking && <p className="st-bubble" aria-hidden="true">{CAPTIONS.thinking}</p>}
      {live && <AvatarEffects mode={phase === 'asleep' ? 'sleeping' : standing ? mode : 'idle'} />}
    </div>
  );
}
