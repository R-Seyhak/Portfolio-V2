'use client';

import { memo, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import type { Ref } from 'react';
import { curvePath } from '../studio/annotationLayout';
import { CALLOUT_PLACES } from './toolkit.config';
import type { CategoryId } from './toolkit.data';

export interface CalloutHandle {
  pointAt: (x: number, y: number) => void;
}

/** Long enough for the old words to go. Matches globals.css. */
const LEAVE_MS = 120;
/** New words may still find their height for this long, because they can't be seen yet. */
const PLACE_MS = 110;
/** How far to the side the words start when they keep next to what they point at, in pixels. */
const BESIDE = 34;

/**
 * The one callout beside the object. It decides itself which part it points at, so the old
 * words leave from where they are before new ones come up beside the next part.
 */
export const ToolkitCallout = memo(function ToolkitCallout({
  category,
  tool,
  text,
  visible,
  narrow,
  handle,
  onShow,
}: {
  category: CategoryId;
  /** The technology the words are about, or null for the whole object. */
  tool: string | null;
  text: string;
  visible: boolean;
  narrow: boolean;
  handle: Ref<CalloutHandle>;
  /** Which technology to point at from now on. */
  onShow: (tool: string | null) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLParagraphElement>(null);
  const line = useRef<SVGPathElement>(null);
  const dot = useRef<SVGCircleElement>(null);
  const from = useRef({ x: 0, y: 0 });
  /** The height the words settled on, so movements of the object don't carry them along. */
  const level = useRef<number | null>(null);
  const since = useRef(0);
  /** How wide the words are, measured again only when they or the stage change. */
  const wide = useRef<number | null>(null);
  // The words that are up. New ones wait until the old ones have gone.
  const [shown, setShown] = useState({ category, tool, text });
  const same = shown.category === category && shown.tool === tool && shown.text === text;
  const on = visible && same;

  useEffect(() => {
    if (same) return;
    const timer = window.setTimeout(() => setShown({ category, tool, text }), LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [same, category, tool, text]);

  const place = CALLOUT_PLACES[shown.category][narrow ? 'narrow' : 'wide'];

  const draw = useRef(() => {});
  draw.current = () => {
    const stage = root.current;
    const text_ = words.current;
    if (!stage || !text_ || !line.current || !dot.current) return;
    const { clientWidth: width, clientHeight: height } = stage;
    const { x: anchor, y: anchorY } = from.current;
    let { side } = place;
    if (wide.current === null) {
      const space = place.x === 'beside' ? 1 : side === 'right' ? 1 - place.x : place.x;
      // Measured from the stage's own corner: a wider box at the old place could reach past the page.
      text_.style.transform = 'none';
      text_.style.maxWidth = `min(${narrow ? 30 : 19}ch, ${Math.floor(space * width)}px)`;
      // Broken over two lines, the words are narrower than the box they are in.
      const lines = document.createRange();
      lines.selectNodeContents(text_);
      wide.current = Math.ceil(lines.getBoundingClientRect().width);
    }
    const room = wide.current;
    let x = 0;
    if (place.x === 'beside') {
      side = anchor + BESIDE + room <= width ? 'right' : 'left';
      x = side === 'right' ? anchor + BESIDE : Math.max(room, anchor - BESIDE);
    } else {
      x = place.x * width;
    }
    const half = text_.offsetHeight / 2;
    const wanted = Math.max(half, place.above ? anchorY - place.y * height : place.y * height);
    if (level.current === null || performance.now() - since.current < PLACE_MS) level.current = wanted;
    const y = level.current;
    const right = side === 'right';
    text_.style.transform = `translate(${(right ? x : x - room).toFixed(1)}px, ${(y - half).toFixed(1)}px)`;
    const end = { x: x + (right ? -9 : 9), y };
    line.current.setAttribute('d', curvePath(from.current, end, side));
    dot.current.setAttribute('cx', from.current.x.toFixed(2));
    dot.current.setAttribute('cy', from.current.y.toFixed(2));
  };

  useImperativeHandle(handle, () => ({
    pointAt: (x, y) => {
      from.current = { x, y };
      draw.current();
    },
  }), []);

  // New words, a new layout or an object that has just arrived. Not when words leave: those stay put.
  useLayoutEffect(() => {
    level.current = null;
    wide.current = null;
    since.current = performance.now();
    onShow(shown.tool);
    draw.current();
  }, [shown, narrow, visible, onShow]);
  useEffect(() => {
    const stage = root.current;
    if (!stage) return;
    const observer = new ResizeObserver(() => {
      wide.current = null;
      draw.current();
    });
    observer.observe(stage);
    if (words.current) observer.observe(words.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={root} className="tk-callout" data-on={on || undefined}>
      <svg className="tk-callout-art" aria-hidden="true">
        <path ref={line} className="tk-callout-line" pathLength={1} />
        <circle ref={dot} className="tk-callout-dot" r={2.6} />
      </svg>
      <p ref={words} className="tk-callout-text">{shown.text}</p>
    </div>
  );
});
