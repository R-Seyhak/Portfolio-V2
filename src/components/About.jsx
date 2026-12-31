'use client';

import { useEffect, useRef, useState } from 'react';
import { PORTFOLIO } from '../data.js';
import { useSiteRevealed } from './loader/loaderClient';
import { PerchAvatar } from './perch/PerchAvatar';

const pad = (n) => String(n).padStart(2, '0');

/** "again.", letter by letter: how far each one is knocked out of place, in ems and degrees. */
const LOOSE = [
  ['a', -0.02, 0.07, -5], ['g', 0.01, -0.09, 4], ['a', 0.03, 0.05, 6],
  ['i', -0.02, -0.12, -9], ['n', 0.02, 0.08, 4], ['.', 0.09, -0.05, 0],
];

/** Written beside the photograph. Each visit of the pointer turns to the next one. */
const ASIDES = ['Professional on paper.', 'Usually debugging something.', 'Rarely this well-dressed.'];

/**
 * Plays the section's entrance once. Side by side, one trigger runs the whole
 * sequence and CSS spaces it out. Stacked, each block waits for its own turn on
 * screen. Hidden states only apply under [data-anim], which is set here, so the
 * section is complete without JavaScript or with reduced motion.
 *
 * Returns the section's ref, and whether the photograph has started to appear.
 */
function useEntrance() {
  const rootRef = useRef(null);
  const [photoShown, setPhotoShown] = useState(false);
  const siteRevealed = useSiteRevealed();

  useEffect(() => {
    const root = rootRef.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    root.setAttribute('data-anim', '');
    return () => root.removeAttribute('data-anim');
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !siteRevealed) return;
    const blocks = [...root.querySelectorAll('[data-reveal]')];
    const sideBySide = window.matchMedia('(min-width: 900px)').matches;

    const show = (block) => {
      // The photograph waits until it can paint, so the wipe never uncovers an
      // empty print. One that fails to load is revealed anyway.
      const img = block.querySelector('img');
      const ready = img ? img.decode().catch(() => {}) : Promise.resolve();
      ready.then(() => {
        block.setAttribute('data-in', '');
        if (img) setPhotoShown(true);
      });
    };
    const io = new IntersectionObserver((entries) => {
      const seen = entries.filter((e) => e.isIntersecting);
      if (!seen.length) return;
      if (sideBySide) {
        blocks.forEach(show);
        io.disconnect();
        return;
      }
      seen.forEach((e) => {
        show(e.target);
        io.unobserve(e.target);
      });
    }, { threshold: 0.2, rootMargin: '0px 0px -8% 0px' });

    (sideBySide ? blocks.filter((b) => b.matches('.ab-title, .ab-figure')) : blocks).forEach((b) => io.observe(b));
    return () => io.disconnect();
  }, [siteRevealed]);

  return [rootRef, photoShown];
}

export function About() {
  const { person, projects, skills } = PORTFOLIO;
  const [rootRef, photoShown] = useEntrance();
  const avatarRef = useRef(null);
  const [aside, setAside] = useState(0);
  const nextAside = (e) => {
    if (e.pointerType === 'mouse') setAside((i) => i + 1);
  };
  const jolt = (e) => {
    e.currentTarget.setAttribute('data-jolt', '');
    avatarRef.current?.fret();
  };
  const settle = (e) => {
    if (e.animationName === 'ab-redraw') e.currentTarget.removeAttribute('data-jolt');
  };

  const stats = [
    { value: `${pad(projects.length)}+`, label: 'Ideas that escaped localhost' },
    { value: pad(skills.length), label: 'Technologies explored' },
    { value: <InfinitySign />, label: 'Just one more feature' },
  ];

  return (
    <section id="about" className="ab scene-band" ref={rootRef}>
      <div className="section-container ab-container">
        <div className="ab-grid">
          <p className="ab-label" data-reveal>
            <span>02 / Behind the pixels</span>
            <span className="ab-rule" aria-hidden="true" />
          </p>

          <h2 className="ab-title" data-reveal>
            <span className="ab-line"><span style={{ '--k': 0 }}>Making things work.</span></span>{' '}
            <span className="ab-line"><em style={{ '--k': 1 }}>Making them look cool.</em></span>{' '}
            <span className="ab-line ab-break" onPointerEnter={jolt} onAnimationEnd={settle}>
              <span style={{ '--k': 2 }}>
                Breaking them{' '}
                <span className="ab-again">
                  <span className="sr-only">again.</span>
                  <span aria-hidden="true">
                    {LOOSE.map(([letter, x, y, r], i) => (
                      <span key={i} className="ab-letter" style={{ '--i': i, '--x': `${x}em`, '--y': `${y}em`, '--r': `${r}deg` }}>
                        {letter}
                      </span>
                    ))}
                  </span>
                  <svg viewBox="0 0 200 14" preserveAspectRatio="none" aria-hidden="true">
                    <path pathLength="1" d="M3 10.5C48 5.2 128 2.6 197 6.4" />
                  </svg>
                </span>
              </span>
            </span>
          </h2>

          <figure className="ab-figure" data-reveal>
            <div className="ab-prints" onPointerEnter={nextAside}>
              <span className="ab-under" aria-hidden="true" />
              <div className="ab-print">
                <div className="ab-photo">
                  <img
                    src="/photos/about.webp"
                    alt="Portrait of Rith Seyhak in a navy suit and blue tie"
                    width={850}
                    height={1106}
                    decoding="async"
                  />
                </div>
                <i className="ab-corner" aria-hidden="true" />
              </div>
              <PerchAvatar ref={avatarRef} photoShown={photoShown} />
              <p className="ab-aside" aria-hidden="true">
                <span key={aside} data-turned={aside > 0 || undefined}>{ASIDES[aside % ASIDES.length]}</span>
                <svg viewBox="0 0 64 60">
                  <path pathLength="1" d="M4 7C28 5 47 18 51 50" />
                  <path pathLength="1" d="M41 42.5 51.4 51.5 58 39.5" />
                </svg>
              </p>
            </div>
            <figcaption className="ab-caption">
              <span>Fig. 01</span> — A rare photograph taken away from a keyboard.
            </figcaption>
          </figure>

          <div className="ab-intro" data-reveal>
            <p>
              Software engineer, Computer Science student, and a <span className="whitespace-nowrap">full-time</span> victim
              of the phrase “just one more feature.”
            </p>
            <ul className="ab-meta" role="list">
              <li>Computer Science</li>
              <li><abbr title="Cambodia Academy of Digital Technology">CADT</abbr></li>
              <li>{person.location}</li>
            </ul>
          </div>

          <dl className="ab-stats" data-reveal>
            {stats.map((s, i) => (
              <div key={s.label} style={{ '--k': i }}>
                <dt>{s.label}</dt>
                <dd>{s.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

/** Drawn, because the site's serif is served without this character. */
function InfinitySign() {
  return (
    <svg className="ab-infinity" viewBox="0 0 92 44" role="img" aria-label="Infinite">
      <path transform="scale(1 .32)" d="M46 68.75C39 34.38 31 10.94 21 10.94 11 10.94 3.5 35.94 3.5 68.75S11 126.56 21 126.56C31 126.56 39 103.12 46 68.75S61 10.94 71 10.94 88.5 35.94 88.5 68.75 81 126.56 71 126.56 53 103.12 46 68.75Z" />
    </svg>
  );
}
