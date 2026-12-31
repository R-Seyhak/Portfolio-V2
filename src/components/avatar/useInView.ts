import { useEffect, useState } from 'react';
import type { RefObject } from 'react';

interface InViewOptions {
  rootMargin?: string;
  threshold?: number;
  /** Stay true after the first intersection, however brief. */
  once?: boolean;
}

/**
 * Whether an element is on screen. On a busy page the browser hands over several changes at
 * once, oldest first, so a quick trip away and back arrives as "left, returned". Only the last
 * one is true now. Going by the first would leave the 3D switched off in plain sight.
 */
export function useInView<T extends Element>(
  ref: RefObject<T>,
  { rootMargin = '0px', threshold = 0, once = false }: InViewOptions = {},
): boolean {
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (changes) => {
        const now = once ? changes.some((change) => change.isIntersecting) : changes[changes.length - 1].isIntersecting;
        setInView(now);
        if (once && now) observer.disconnect();
      },
      { rootMargin, threshold },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, rootMargin, threshold, once]);

  return inView;
}

export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const sync = () => setVisible(document.visibilityState === 'visible');
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  return visible;
}
