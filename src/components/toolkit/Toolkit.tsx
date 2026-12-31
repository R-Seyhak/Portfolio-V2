'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useInView } from '../avatar/useInView';
import { usePrefersReducedMotion } from '../avatar/usePrefersReducedMotion';
import { ToolkitPanel, ToolkitRows } from './ToolkitDirectory';
import { ToolkitStage } from './ToolkitStage';
import { SHOW_TOOL } from './toolLinks';
import { CATEGORIES, categoryOf } from './toolkit.data';
import type { CategoryId } from './toolkit.data';
import { useToolkit } from './useToolkit';

/** Below this width the lists move under the object. Matches globals.css. */
const STACKED = '(max-width: 899px)';
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const jump = (top: number) => {
  const root = document.documentElement;
  const { scrollBehavior } = root.style;
  root.style.scrollBehavior = 'auto';
  window.scrollTo(0, top);
  root.style.scrollBehavior = scrollBehavior;
};
const headerBottom = () => document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 60;

/** 03 · My toolkit: a numbered directory of every technology, with one object per category beside it. */
export function Toolkit() {
  const [state, actions] = useToolkit();
  const reduced = usePrefersReducedMotion();
  const body = useRef<HTMLDivElement>(null);
  const directory = useRef<HTMLDivElement>(null);
  const [stacked, setStacked] = useState(false);
  const [room, setRoom] = useState<number>();
  const [approached, setApproached] = useState<CategoryId | null>(null);
  const near = useInView(body, { rootMargin: '700px', once: true });
  const entered = useInView(body, { rootMargin: '0px 0px -22% 0px', once: true });

  useIsomorphicLayoutEffect(() => {
    const query = window.matchMedia(STACKED);
    const sync = () => setStacked(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  // Room for the tallest list is kept from the start, so opening a row never moves the page.
  useEffect(() => {
    const element = directory.current;
    if (!element || stacked) {
      setRoom(undefined);
      return;
    }
    const measure = () => {
      const height = (nodes: Iterable<Element>) => Array.from(nodes, (node) => node.getBoundingClientRect().height);
      const rows = height(element.querySelectorAll('.tk-heading')).reduce((sum, value) => sum + value, 0);
      const lists = height(element.querySelectorAll('.tk-panel-room'));
      setRoom(Math.ceil(rows + Math.max(0, ...lists) + CATEGORIES.length + 1));
    };
    measure();
    const observer = new ResizeObserver(measure);
    element.querySelectorAll('.tk-panel-room, .tk-heading').forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [stacked]);

  // On a phone the object sits under the rows, so bring it up if the choice left it below the fold.
  const chosen = useRef(state.category);
  useEffect(() => {
    if (chosen.current === state.category) return;
    chosen.current = state.category;
    if (!stacked) return;
    const frame = requestAnimationFrame(() => {
      const stage = body.current?.querySelector('.tk-stage')?.getBoundingClientRect();
      const top = directory.current?.getBoundingClientRect().top;
      if (!stage || top === undefined) return;
      const by = Math.min(stage.bottom + 12 - window.innerHeight, top - headerBottom() - 8);
      if (by > 6) window.scrollBy({ top: by, behavior: reduced ? 'auto' : 'smooth' });
    });
    return () => cancelAnimationFrame(frame);
  }, [state.category, stacked, reduced]);

  // A technology's tag in a project opens it here.
  const [request, setRequest] = useState<{ tool: string } | null>(null);
  useEffect(() => {
    const onShow = (event: Event) => {
      const tool = (event as CustomEvent<string>).detail;
      if (!categoryOf(tool)) return;
      event.preventDefault();
      actions.pick(tool, true);
      setRequest({ tool });
    };
    window.addEventListener(SHOW_TOOL, onShow);
    return () => window.removeEventListener(SHOW_TOOL, onShow);
  }, [actions]);
  useEffect(() => {
    if (!request) return;
    const element = body.current;
    const button = element?.querySelector<HTMLElement>(`[data-tool="${CSS.escape(request.tool)}"]`);
    if (!element || !button) return;
    const bar = headerBottom();
    const part = stacked ? element.querySelector('.tk-stage') ?? element : element;
    const box = part.getBoundingClientRect();
    // Centred under the header where it fits, and otherwise from its top.
    const spare = Math.max(16, (window.innerHeight - bar - (stacked ? 0 : box.height)) / 2);
    jump(window.scrollY + box.top - bar - (stacked ? 8 : spare));
    button.focus({ preventScroll: true });
    window.history.pushState(null, '', '#skills');
  }, [request, stacked]);

  const approach = useCallback((id: CategoryId) => setApproached(id), []);
  const panels = CATEGORIES.map((category) => (
    <ToolkitPanel
      key={category.id}
      category={category}
      open={category.id === state.category}
      tool={category.id === state.category ? state.tool : null}
      actions={actions}
    />
  ));

  return (
    <section id="skills" className="py-[var(--section-y)] relative scene-band scene-band--alt">
      <div className="section-container tk-container">
        <div className="section-header">
          <div className="font-mono font-medium text-[13px] tracking-[-0.02em] text-ink-3">/ 03 · my toolkit</div>
          <div>
            <h2 className="font-display font-semibold text-ink tracking-[-0.015em] leading-[1.08]" style={{ fontSize: 'clamp(27px,min(8.4vw,2.2vw + 22px),54px)' }}>
              The things I <em className="tk-accent">build with.</em>
            </h2>
            <p className="mt-3.5 max-w-[560px] text-ink-2 text-[15px] leading-relaxed">
              A collection of tools, languages and frameworks behind my work.
            </p>
          </div>
        </div>

        <div
          ref={body}
          className="tk"
          data-in={entered || undefined}
          onKeyDown={(event) => {
            if (event.key === 'Escape') actions.clear();
          }}
        >
          <div ref={directory} className="tk-directory" style={{ '--tk-room': room ? `${room}px` : undefined } as CSSProperties}>
            <ToolkitRows open={state.category} tool={state.tool} inline={!stacked} actions={actions} onApproach={approach} />
          </div>
          <ToolkitStage
            state={state}
            actions={actions}
            entered={entered}
            reduced={reduced}
            narrow={stacked}
            near={near}
            approached={approached}
          />
          {stacked && <div className="tk-lists">{panels}</div>}
        </div>
      </div>
    </section>
  );
}
