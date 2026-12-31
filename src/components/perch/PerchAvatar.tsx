'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import type { RithAvatarHandle } from '../avatar/avatar.types';
import { useInView, usePageVisible } from '../avatar/useInView';
import { usePrefersReducedMotion } from '../avatar/usePrefersReducedMotion';
import { useSiteRevealed } from '../loader/loaderClient';
import { requestSceneCanvas, showSceneCanvas, supportsWebGL, useSceneCanvas } from '../three/sceneStore';
import { ARRIVE_AFTER_MS, LINES, LINE_MS, PERCH_STILL } from './perch.config';
import type { PerchDirector } from './perchDirector';

const PerchScene = dynamic(() => import('./PerchScene'), { ssr: false });

export interface PerchAvatarHandle {
  /** The headline is about to break something again. */
  fret: () => void;
}

interface PerchAvatarProps {
  /** The photograph has started to appear, so the avatar may follow. */
  photoShown: boolean;
}

/**
 * The small avatar on its chair by the photograph. It loads when the section is near, arrives
 * once the photograph is there, and stops drawing off screen. Without WebGL a still takes
 * its place, and it can still be pressed.
 */
export const PerchAvatar = forwardRef<PerchAvatarHandle, PerchAvatarProps>(function PerchAvatar({ photoShown }, ref) {
  const spotRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<RithAvatarHandle>(null);
  const seatedRef = useRef(false);
  const lastLine = useRef(-1);

  const { failed } = useSceneCanvas();
  const revealed = useSiteRevealed();
  const reducedMotion = usePrefersReducedMotion();
  const pageVisible = usePageVisible();
  const near = useInView(spotRef, { rootMargin: '500px', once: true });
  const onScreen = useInView(spotRef);
  const seen = useInView(spotRef, { threshold: 0.6, once: true });

  const [director, setDirector] = useState<PerchDirector | null>(null);
  const [mounted, setMounted] = useState(false);
  const [broken, setBroken] = useState(false);
  const [ready, setReady] = useState(false);
  const [due, setDue] = useState(false);
  const [seated, setSeated] = useState(false);
  const [line, setLine] = useState<{ rows: readonly string[]; id: number } | null>(null);
  const unavailable = failed || broken;
  const present = due && (unavailable || seated);

  useEffect(() => {
    if (mounted || unavailable || !revealed || !near) return;
    if (!supportsWebGL()) {
      setBroken(true);
      return;
    }
    requestSceneCanvas();
    setMounted(true);
  }, [mounted, unavailable, revealed, near]);

  useEffect(() => {
    if (!photoShown || !seen) return;
    const timer = window.setTimeout(() => setDue(true), reducedMotion ? 0 : ARRIVE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [photoShown, seen, reducedMotion]);

  // Runs for every new director as well. If the scene is ever rebuilt, the new avatar takes the
  // old one's place on the chair. It would otherwise wait behind the photograph for good.
  useEffect(() => {
    if (!director || !ready || !due) return;
    director.arrive(reducedMotion, seatedRef.current, () => {
      seatedRef.current = true;
      setSeated(true);
    });
  }, [director, ready, due, reducedMotion]);

  useEffect(() => {
    if (!line) return;
    const timer = window.setTimeout(() => setLine(null), LINE_MS);
    return () => window.clearTimeout(timer);
  }, [line]);

  useImperativeHandle(ref, () => ({ fret: () => director?.fret() }), [director]);

  const markReady = useCallback(() => {
    setReady(true);
    showSceneCanvas();
  }, []);
  const markBroken = useCallback(() => setBroken(true), []);

  const speak = () => {
    // Any line but the last one.
    const step = lastLine.current < 0 ? Math.floor(Math.random() * LINES.length) : 1 + Math.floor(Math.random() * (LINES.length - 1));
    const next = (Math.max(lastLine.current, 0) + step) % LINES.length;
    lastLine.current = next;
    const { rows, does } = LINES[next];
    setLine((previous) => ({ rows, id: (previous?.id ?? 0) + 1 }));
    if (!director || reducedMotion) return;
    director.interrupt();
    if (does === 'fret') {
      avatarRef.current?.release();
      director.fret();
    } else avatarRef.current?.perform(does);
  };
  const attend = (on: boolean) => director?.attend(on);

  return (
    <>
      <i className="ab-shade" data-on={present || undefined} aria-hidden="true" />
      <div ref={spotRef} className="ab-perch">
        {mounted && !unavailable && (
          <PerchScene
            avatarRef={avatarRef}
            onDirector={setDirector}
            active={onScreen && pageVisible}
            reducedMotion={reducedMotion}
            onReady={markReady}
            onError={markBroken}
          />
        )}
        {unavailable && due && (
          <img className="ab-perch-still" src={PERCH_STILL.src} width={PERCH_STILL.width} height={PERCH_STILL.height} alt="" />
        )}
        {present && (
          <button
            type="button"
            className="ab-perch-hit"
            aria-label="Miniature Rith, sitting on a chair by the photograph. Press for a comment."
            onClick={speak}
            onPointerEnter={(event) => event.pointerType === 'mouse' && attend(true)}
            onPointerLeave={() => attend(false)}
            onFocus={(event) => event.currentTarget.matches(':focus-visible') && attend(true)}
            onBlur={() => attend(false)}
          />
        )}
        <p className="ab-says" role="status">
          {line && (
            <span key={line.id}>
              {line.rows[0]} <br />
              {line.rows[1]}
            </span>
          )}
        </p>
      </div>
    </>
  );
});
