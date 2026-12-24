'use client';

import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'react';
import type { CSSProperties, RefObject } from 'react';
import { boxShape, curvePath, findPlace, stillFits } from './annotationLayout';
import type { Box, Fit, Point, Setting, Shape, Surroundings } from './annotationLayout';
import { ANNOTATIONS, DUSK, NEVER_CROSSED, NIGHT_INK, OUTLINES, PALE_GROUND, REVEAL, SPACING, SURFACES } from './annotations.config';
import type { AnnotationId, OutlineName } from './annotations.config';
import type { AnchorProbeRef } from './StudioAnchors';
import { FRAME, LIGHTS, SHADOWS, backdropAt } from './studio.config';

export interface AnnotationHandle {
  /** The object under the mouse, or the one with keyboard focus. The mouse wins. */
  point: (source: 'pointer' | 'focus', id: AnnotationId | null) => void;
}

interface Props {
  stageRef: RefObject<HTMLElement>;
  /** The box that holds the reference frame. */
  frameRef: RefObject<HTMLElement>;
  probeRef: AnchorProbeRef;
  /** The 3D is on screen, so anchors are live. Without it they come from the still picture. */
  live: boolean;
  /** On screen and in a visible tab. Otherwise nothing shows and nothing waits. */
  active: boolean;
  /** Where the avatar and its chair are. `moving` is somewhere in between. */
  body: 'seated' | 'away' | 'moving';
  /** The avatar is busy, so it and its chair don't ask for a tap. */
  busy: boolean;
  night: boolean;
  reducedMotion: boolean;
}

/** Text that a label must not cover, by how it is measured: its lines, or its whole box. */
const TEXT = '.hero-eyebrow, .hero-title, .hero-lede';
const BLOCKS = '.hero-btn, .hero-link, .hero-marquee';
const FIXED = '.site-header, .rail-list, .rail-line';

/** How far above the studio a label may start, in pixels. */
const LIFT = 26;

/** How wide the picture's pixels are on a 1440 by 900 screen, where the offsets were set. */
const USUAL_SCALE = 0.664;

interface Page {
  width: number;
  height: number;
  frame: { x: number; y: number; scale: number };
  text: Shape[];
  outlines: Map<OutlineName, Shape>;
}

/** The label split over two lines of similar length. */
function onTwoLines(text: string) {
  const words = text.split(' ');
  let best = text;
  if (text.length < 12) return text;
  let shortest = Infinity;
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const longest = Math.max(lines[0].length, lines[1].length);
    if (longest < shortest) [best, shortest] = [lines.join('\n'), longest];
  }
  return best;
}

/**
 * The one label over the studio: a dot on the object, a line, and a few words in the
 * open space beside it. Nothing here can be pressed. The text keeps its place on screen
 * while the dot follows its point on the object.
 */
export const StudioAnnotation = forwardRef<AnnotationHandle, Props>(function StudioAnnotation(props, ref) {
  const root = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;

  const note = useMemo(() => {
    const wish: Record<'pointer' | 'focus', AnnotationId | null> = { pointer: null, focus: null };
    let shown: AnnotationId | null = null;
    let leaving = false;
    /** The label on its way out has the wrong place or words, so it may not turn back. */
    let stale = false;
    let fit: Fit | null = null;
    /** The avatar is standing in front of the object, so there is nothing to draw a line to. */
    let covered = false;
    let timer = 0;
    let page: Page | null = null;

    const part = <T extends Element>(name: string) => root.current!.querySelector<T>(name)!;

    /** Everything about the page that only a resize changes. */
    const measure = (): Page | null => {
      const { stageRef, frameRef } = latest.current;
      const stage = stageRef.current;
      const box = frameRef.current?.getBoundingClientRect();
      const hero = stage?.closest('section');
      if (!stage || !box || !hero) return null;
      const origin = stage.getBoundingClientRect();
      const local = (rect: DOMRect): Shape =>
        boxShape({
          left: rect.left - origin.left,
          right: rect.right - origin.left,
          top: rect.top - origin.top,
          bottom: rect.bottom - origin.top,
        });
      const text: Shape[] = [];
      const range = document.createRange();
      hero.querySelectorAll(TEXT).forEach((element) => {
        range.selectNodeContents(element);
        for (const rect of range.getClientRects()) if (rect.width) text.push(local(rect));
      });
      hero.querySelectorAll(BLOCKS).forEach((element) => {
        const rect = element.getBoundingClientRect();
        if (rect.width) text.push(local(rect));
      });
      const frame = { x: box.left - origin.left, y: box.top - origin.top, scale: box.width / FRAME.width };
      const outlines = new Map(
        Object.entries(OUTLINES).map(([name, points]) => [
          name as OutlineName,
          points.map(([x, y]) => ({ x: frame.x + x * frame.scale, y: frame.y + y * frame.scale })),
        ]),
      );
      return { width: origin.width, height: origin.height, frame, text, outlines };
    };

    /** Where the anchor is, in stage pixels. */
    const locate = (id: AnnotationId, atRest: boolean): Point | null => {
      const { probeRef, live, body } = latest.current;
      page ??= measure();
      if (!page) return null;
      const probe = live ? probeRef.current : null;
      if (probe) {
        const at = probe.locate(id, body !== 'seated', atRest);
        return at && { x: at.x * page.width, y: at.y * page.height };
      }
      const [x, y] = ANNOTATIONS[id].still;
      return { x: page.frame.x + x * page.frame.scale, y: page.frame.y + y * page.frame.scale };
    };

    const surroundings = (id: AnnotationId, from: Point): Surroundings | null => {
      const stage = latest.current.stageRef.current;
      if (!stage || !page) return null;
      const { body } = latest.current;
      const origin = stage.getBoundingClientRect();
      const { edge } = SPACING;
      const bounds: Box = {
        left: edge - origin.left,
        // Stacked under the introduction, a label may use the gap above the studio but go no higher.
        top: Math.max(edge - origin.top, -LIFT),
        right: document.documentElement.clientWidth - edge - origin.left,
        bottom: window.innerHeight - edge - origin.top,
      };
      const text = [...page.text];
      // The header and the rail stay put while the page scrolls under them.
      document.querySelectorAll(FIXED).forEach((element) => {
        const { left, right, top, bottom, width } = element.getBoundingClientRect();
        if (width) text.push(boxShape({ left: left - origin.left, right: right - origin.left, top: top - origin.top, bottom: bottom - origin.top }));
      });
      const result = { bounds, text, solid: [] as Shape[], surfaces: [] as Shape[], uncrossed: [...text], avoided: [] as Shape[] };
      page.outlines.forEach((shape, name) => {
        if (name === 'rug') return; // Its bands are listed on their own, and its middle is free.
        const people = /^(chair|avatar|head)(Away)?$/.exec(name);
        if (people && ((people[2] && body === 'seated') || (!people[2] && body === 'away'))) return;
        (SURFACES.has(name) ? result.surfaces : result.solid).push(shape);
        // A line has to leave the object it starts on, and whatever that stands on.
        const own = name === id || (id === 'avatar' && /^(avatar|head)/.test(name)) || (id === 'chair' && name.startsWith('chair'));
        if (own) return;
        if (NEVER_CROSSED.has(name)) result.uncrossed.push(shape);
        else if (!SURFACES.has(name) && !covers(shape, from)) result.avoided.push(shape);
      });
      return result;
    };

    /** Each way of setting the label, measured with the page's own font. */
    const settings = (id: AnnotationId): Setting[] => {
      const { label, compact, twoLines } = ANNOTATIONS[id];
      const whole = [label, onTwoLines(label)];
      const words = part<HTMLElement>('.st-note-words');
      const text = part<HTMLElement>('.st-note-text');
      const mark = part<HTMLElement>('.st-note-mark');
      return [...new Set([...(twoLines ? whole.reverse() : whole), compact, onTwoLines(compact)])].map((version) => {
        words.textContent = version;
        const lines = version.split('\n').length;
        const lastBaseline = mark.offsetTop + mark.offsetHeight;
        const lineHeight = text.offsetHeight / lines;
        return {
          text: version,
          width: text.offsetWidth,
          height: text.offsetHeight,
          lastBaseline,
          firstBaseline: lastBaseline - lineHeight * (lines - 1),
        };
      });
    };

    const draw = () => {
      if (!shown) return;
      const at = locate(shown, false);
      const element = root.current;
      if (!element) return;
      element.toggleAttribute('data-behind', !at);
      if (!at) return;
      part('.st-note-dot').setAttribute('transform', `translate(${at.x.toFixed(2)} ${at.y.toFixed(2)})`);
      if (fit?.end) part('.st-note-line').setAttribute('d', curvePath(at, fit.end, fit.side));
    };

    /** Chooses the label's place. Returns false when the one it has is still good. */
    const settle = (id: AnnotationId, keep: boolean) => {
      const from = locate(id, true);
      const near = from && surroundings(id, from);
      if (!page || !from || !near) return false;
      const { body } = latest.current;
      const hidden = body === 'away' && id !== 'avatar' && covers(page.outlines.get('avatarAway')!, from);
      if (keep && fit && hidden === covered && stillFits(fit, from, near)) return false;
      covered = hidden;
      const annotation = ANNOTATIONS[id];
      const places = (body !== 'seated' && annotation.away?.places) || annotation.places;
      const scale = Math.min(1.25, Math.max(0.55, page.frame.scale / USUAL_SCALE));
      fit = findPlace(from, places, settings(id), near, scale);
      return true;
    };

    /** Writes the chosen place into the page. */
    const write = (id: AnnotationId) => {
      const element = root.current;
      if (!element) return;
      const text = part<HTMLElement>('.st-note-text');
      element.dataset.id = id;
      element.toggleAttribute('data-leads', !!ANNOTATIONS[id].href);
      element.toggleAttribute('data-bare', !fit);
      element.toggleAttribute('data-unlined', !fit?.end);
      element.toggleAttribute('data-covered', !!fit && covered);
      if (fit) {
        // Word by word, because at night each one takes the ink that suits its own place.
        part('.st-note-words').replaceChildren(
          ...fit.text.split(/(\s)/).map((piece) => {
            if (!piece.trim()) return piece;
            const word = document.createElement('span');
            word.textContent = piece;
            return word;
          }),
        );
        text.style.left = `${fit.box.left.toFixed(1)}px`;
        text.style.top = `${fit.box.top.toFixed(1)}px`;
        text.style.textAlign = fit.side === 'left' ? 'right' : 'left';
      }
      shade();
    };

    /** How dark the night is at a point of the stage, 0 to 1. */
    const nightAt = (x: number, y: number) => {
      const { night, live } = latest.current;
      if (!page || !night || !live) return 0;
      const stacked = window.innerWidth < SHADOWS.minWidthPx;
      return backdropAt(x / page.width, y / page.height, page.height, stacked) * LIGHTS.night.backdrop;
    };

    /** The ink that reads best at a point of the stage, by what lies there. */
    const inkAt = (x: number, y: number) => {
      if (PALE_GROUND.some((name) => page && covers(page.outlines.get(name)!, { x, y }))) return 'dark';
      return nightAt(x, y) > NIGHT_INK ? 'pale' : 'page';
    };

    /** A label can reach from the page into the night, so each word is judged where it stands. */
    const shade = () => {
      if (!root.current || !fit) return;
      const { left, right, top, bottom } = fit.box;
      const y = (top + bottom) / 2;
      root.current.querySelectorAll<HTMLElement>('.st-note-words span').forEach((word) => {
        const ink = inkAt(left + word.offsetLeft + word.offsetWidth / 2, top + word.offsetTop + word.offsetHeight / 2);
        word.style.color = `var(--note-${ink})`;
      });
      // The arrow follows the words, and the line is judged at the end that meets them.
      const [arrow, end] = [inkAt(right, y), inkAt(fit.side === 'left' ? right : left, y)];
      const blue = (ink: string, x: number) => (ink === 'page' && nightAt(x, y) > DUSK ? 'dusk' : ink);
      root.current.dataset.arrow = blue(arrow, right);
      root.current.dataset.line = blue(end, fit.side === 'left' ? right : left);
    };

    const later = (ms: number, run: () => void) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(run, ms);
    };

    const wanted = () => {
      const { active, busy } = latest.current;
      if (!active) return null;
      const quiet = (id: AnnotationId | null) => busy && (id === 'avatar' || id === 'chair');
      if (wish.pointer && !quiet(wish.pointer)) return wish.pointer;
      return wish.focus;
    };
    /** With the keyboard on a busy avatar there is only the ring. */
    const wordless = (id: AnnotationId) => latest.current.busy && id === 'avatar';

    const reveal = () => {
      const id = wanted();
      const element = root.current;
      if (!id || !element) return;
      shown = id;
      leaving = stale = false;
      fit = null;
      page ??= measure();
      // The words need the arrow's width too, so the element is told first.
      element.toggleAttribute('data-leads', !!ANNOTATIONS[id].href);
      if (!wordless(id)) settle(id, false);
      write(id);
      element.toggleAttribute('data-ring', wish.focus === id);
      draw();
      // Read once, so the hidden state is the one that the transitions start from.
      void element.offsetWidth;
      element.setAttribute('data-on', '');
      latest.current.probeRef.current?.glow(wordless(id) ? null : id);
    };

    const leave = (then: () => void) => {
      root.current?.removeAttribute('data-on');
      latest.current.probeRef.current?.glow(null);
      leaving = true;
      later(latest.current.reducedMotion ? 0 : REVEAL.exit, () => {
        shown = null;
        leaving = stale = false;
        fit = null;
        root.current?.removeAttribute('data-ring');
        then();
      });
    };

    /** Brings what is on screen in line with what is wanted. One label at a time. */
    const sync = () => {
      const id = wanted();
      if (shown && id === shown) {
        if (stale) return;
        if (leaving) {
          window.clearTimeout(timer);
          leaving = false;
          root.current?.setAttribute('data-on', '');
          latest.current.probeRef.current?.glow(wordless(id) ? null : id);
        }
        root.current?.toggleAttribute('data-ring', wish.focus === id);
        return;
      }
      if (shown) {
        if (!leaving) leave(sync);
        return;
      }
      if (id) later(wish.focus === id && !wish.pointer ? 0 : REVEAL.intent, reveal);
      else window.clearTimeout(timer);
    };

    return {
      point(source: 'pointer' | 'focus', id: AnnotationId | null) {
        if (wish[source] === id) return;
        wish[source] = id;
        sync();
      },
      sync,
      draw,
      shade,
      /** The room has changed: the avatar got up or sat down, or became free to talk. */
      review() {
        if (!shown || leaving) return sync();
        if (wanted() !== shown) return sync();
        const bare = !fit;
        if (bare !== wordless(shown) || (!bare && settle(shown, true))) {
          stale = true;
          leave(sync);
        }
      },
      /** The page has a new shape. Whatever is up moves at once. */
      reflow() {
        page = null;
        if (!shown || leaving) return;
        if (!wordless(shown)) settle(shown, false);
        write(shown);
        draw();
      },
      stop() {
        window.clearTimeout(timer);
        shown = null;
        leaving = stale = false;
        fit = null;
        root.current?.removeAttribute('data-on');
        root.current?.removeAttribute('data-ring');
        latest.current.probeRef.current?.glow(null);
      },
    };
  }, []);

  useImperativeHandle(ref, () => ({ point: note.point }), [note]);

  const { stageRef, frameRef, probeRef, live, active, body, busy, night } = props;

  // The scene calls this between moving things and drawing them.
  useLayoutEffect(() => {
    const probe = probeRef.current;
    if (!live || !probe) return;
    probe.onFrame = note.draw;
    return () => {
      probe.onFrame = null;
    };
  }, [live, note, probeRef]);

  useEffect(() => {
    if (active) note.sync();
    else note.stop();
  }, [active, note]);
  useEffect(() => note.review(), [body, busy, note]);
  useEffect(() => note.shade(), [night, live, note]);

  useEffect(() => {
    const [stage, frame] = [stageRef.current, frameRef.current];
    if (!stage || !frame) return;
    const observer = new ResizeObserver(note.reflow);
    observer.observe(stage);
    observer.observe(frame);
    let mounted = true;
    document.fonts?.ready.then(() => {
      if (mounted) note.reflow();
    });
    return () => {
      mounted = false;
      observer.disconnect();
      note.stop();
    };
  }, [note, stageRef, frameRef]);

  const timing = {
    '--note-dot': `${REVEAL.dot}ms`,
    '--note-line': `${REVEAL.line}ms`,
    '--note-text': `${REVEAL.text}ms`,
    '--note-arrow': `${REVEAL.arrow}ms`,
    '--note-exit': `${REVEAL.exit}ms`,
    '--note-rise': `${REVEAL.rise}px`,
  } as CSSProperties;

  return (
    <div ref={root} className="st-note" style={timing} aria-hidden="true">
      <svg className="st-note-art">
        <path className="st-note-line" pathLength={1} />
        <g className="st-note-dot">
          <circle className="st-note-ring" r={8} />
          <circle className="st-note-point" r={1.9} />
        </g>
      </svg>
      <span className="st-note-text">
        <span className="st-note-words" />
        <svg className="st-note-arrow" viewBox="0 0 24 24">
          <path d="M7 17 17 7M8 7h9v9" />
        </svg>
        <i className="st-note-mark" />
      </span>
    </div>
  );
});

/** Whether a convex outline has a point inside it. */
function covers(shape: Shape, { x, y }: Point) {
  let sign = 0;
  for (let i = 0; i < shape.length; i++) {
    const a = shape[i];
    const b = shape[(i + 1) % shape.length];
    const cross = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
    if (cross && sign && Math.sign(cross) !== sign) return false;
    if (cross) sign = Math.sign(cross);
  }
  return true;
}
