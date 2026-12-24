'use client';

import dynamic from 'next/dynamic';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useInView, usePageVisible } from '../avatar/useInView';
import { onSceneFailure, requestSceneCanvas, showSceneCanvas, supportsWebGL } from '../three/sceneStore';
import { PhonePreviews } from './PhonePreviews';
import { ToolkitCallout } from './ToolkitCallout';
import type { CalloutHandle } from './ToolkitCallout';
import type { ToolkitInput } from './ToolkitScene';
import { PREVIEWS } from './previews';
import { HOVER, stillUrl } from './toolkit.config';
import { CATEGORIES, findTool } from './toolkit.data';
import type { CategoryId } from './toolkit.data';
import type { ToolkitActions, ToolkitState } from './useToolkit';

const ToolkitScene = dynamic(() => import('./ToolkitScene'), { ssr: false });

/** `loading` shows nothing yet, `live` is 3D, and `still` is the pictures, for browsers without WebGL. */
type Mode = 'loading' | 'live' | 'still';

const label = (id: CategoryId) => CATEGORIES.find((category) => category.id === id)!;

/** The object beside the directory: 3D where it works, and a picture of the same object where it doesn't. */
export const ToolkitStage = memo(function ToolkitStage({
  state,
  actions,
  entered,
  reduced,
  narrow,
  near,
  approached,
}: {
  state: ToolkitState;
  actions: ToolkitActions;
  entered: boolean;
  reduced: boolean;
  narrow: boolean;
  /** The section is close enough to start loading. */
  near: boolean;
  /** The row the visitor is reaching for, which jumps the queue. */
  approached: CategoryId | null;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const callout = useRef<CalloutHandle>(null);
  const input = useRef<ToolkitInput>({ pointer: null, hit: null, about: null });
  const [mode, setMode] = useState<Mode>('loading');
  const [mounted, setMounted] = useState(false);
  const [ready, setReady] = useState<readonly CategoryId[]>([]);
  /** Objects that couldn't be loaded, which are shown as pictures while the others stay 3D. */
  const [broken, setBroken] = useState<readonly CategoryId[]>([]);
  const [wanted, setWanted] = useState<readonly CategoryId[]>([CATEGORIES[0].id]);
  const onScreen = useInView(stage, { rootMargin: '80px' });
  const visible = usePageVisible();

  useEffect(() => {
    if (!near || mounted) return;
    if (!supportsWebGL()) {
      setMode('still');
      return;
    }
    requestSceneCanvas();
    setMounted(true);
  }, [near, mounted]);

  const fail = useCallback(() => setMode('still'), []);
  useEffect(() => onSceneFailure(fail), [fail]);

  // What the visitor asks for comes first. The rest load one at a time, once it's there.
  useEffect(() => {
    if (!mounted || mode === 'still') return;
    const add = (id: CategoryId) => setWanted((list) => (list.includes(id) ? list : [...list, id]));
    add(state.category);
    const done = (id: CategoryId) => ready.includes(id) || broken.includes(id);
    if (!done(CATEGORIES[0].id)) return;
    if (approached) add(approached);
    if (!wanted.every(done)) return;
    const next = CATEGORIES.find((category) => !wanted.includes(category.id));
    if (!next) return;
    const timer = window.setTimeout(() => add(next.id), 400);
    return () => window.clearTimeout(timer);
  }, [mounted, mode, state.category, approached, ready, broken, wanted]);

  const onReady = useCallback((id: CategoryId) => {
    setReady((list) => (list.includes(id) ? list : [...list, id]));
    setMode((current) => (current === 'still' ? current : 'live'));
    showSceneCanvas();
  }, []);

  const onBroken = useCallback((id: CategoryId) => {
    setBroken((list) => (list.includes(id) ? list : [...list, id]));
  }, []);

  const flat = mode === 'still';
  const still = flat || broken.includes(state.category);
  const shown = still ? state.category : state.shown;

  // The callout follows a choice a moment later, so sweeping over a list is quiet.
  const focus = state.hover ?? state.tool;
  const [spoken, setSpoken] = useState(focus);
  useEffect(() => {
    const timer = window.setTimeout(() => setSpoken(focus), HOVER.calloutMs);
    return () => window.clearTimeout(timer);
  }, [focus]);
  const about = label(shown).tools.some((tool) => tool.name === spoken) ? spoken : null;
  const text = findTool(about)?.callout || label(shown).callout;
  const onCallout = useCallback((tool: string | null) => {
    input.current.about = tool;
  }, []);

  const at = (event: ReactPointerEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width) * 2 - 1, y: 1 - ((event.clientY - box.top) / box.height) * 2 };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse') return;
    const point = at(event);
    input.current.pointer = point;
    const hit = event.target === event.currentTarget ? input.current.hit?.(point.x, point.y) ?? null : null;
    event.currentTarget.toggleAttribute('data-over', hit !== null);
    actions.hover(hit?.tool ?? null);
  };
  const onPointerLeave = (event: ReactPointerEvent<HTMLDivElement>) => {
    input.current.pointer = null;
    event.currentTarget.removeAttribute('data-over');
    actions.hover(null);
  };

  return (
    <div
      ref={stage}
      className="tk-stage"
      data-mode={still ? 'still' : mode}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      onClick={(event) => {
        const point = at(event);
        const hit = input.current.hit?.(point.x, point.y);
        if (hit?.tool) actions.pick(hit.tool);
        else if (hit) actions.preview((state.preview + 1) % PREVIEWS.length);
      }}
    >
      {mounted && !flat && (
        <ToolkitScene
          state={state}
          input={input}
          active={onScreen && visible}
          entered={entered}
          reduced={reduced}
          veil={veil}
          wanted={wanted}
          onReady={onReady}
          onBroken={onBroken}
          onStage={actions.stage}
          onAnchor={(x, y) => callout.current?.pointAt(x, y)}
          onError={fail}
        />
      )}
      {!flat && <div ref={veil} className="tk-veil" aria-hidden="true" />}
      {still && (
        <figure className="tk-still" key={shown}>
          {/* The phone's picture can't change its screen, so the screen is shown by itself. */}
          {shown === 'mobile' ? (
            <img className="tk-still-screen" src={PREVIEWS[state.preview].src} alt={`${PREVIEWS[state.preview].title}, ${PREVIEWS[state.preview].screen}`} width={420} height={964} decoding="async" />
          ) : (
            <img src={stillUrl(shown)} alt="" width={1080} height={900} decoding="async" />
          )}
          {shown !== 'mobile' && <figcaption>{text}</figcaption>}
        </figure>
      )}
      {!still && (
        <ToolkitCallout
          category={shown}
          tool={about}
          text={text}
          visible={state.settled && shown === state.category}
          narrow={narrow}
          handle={callout}
          onShow={onCallout}
        />
      )}
      {shown === 'mobile' && (still || state.category === 'mobile') && <PhonePreviews index={state.preview} onShow={actions.preview} />}
      <noscript>
        {/* Lazy, or React asks for it up front in every browser. */}
        <img className="tk-still" src={stillUrl(CATEGORIES[0].id)} alt="" width={1080} height={900} loading="lazy" />
      </noscript>
    </div>
  );
});
