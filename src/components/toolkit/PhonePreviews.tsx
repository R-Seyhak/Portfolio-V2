'use client';

import { memo } from 'react';
import { openProjects } from '../projectLinks';
import { PREVIEWS } from './previews';

const Chevron = ({ back }: { back?: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={back ? 'M14.5 5.5 8 12l6.5 6.5' : 'M9.5 5.5 16 12l-6.5 6.5'} />
  </svg>
);

/** Moves through the phone's screens. Nothing changes until the visitor asks. */
export const PhonePreviews = memo(function PhonePreviews({ index, onShow }: { index: number; onShow: (index: number) => void }) {
  const { title, screen, project } = PREVIEWS[index];
  const turn = (by: number) => onShow((index + by + PREVIEWS.length) % PREVIEWS.length);
  return (
    <div className="tk-previews" role="group" aria-label="Application screens" onClick={(event) => event.stopPropagation()}>
      <button type="button" className="tk-turn" onClick={() => turn(-1)} aria-label="Previous screen">
        <Chevron back />
      </button>
      <p className="tk-preview-name" aria-live="polite">
        <a href="#projects" className="tk-project" onClick={(event) => openProjects(event, project)}>{title}</a>
        <span>{screen}, {index + 1} of {PREVIEWS.length}</span>
      </p>
      <button type="button" className="tk-turn" onClick={() => turn(1)} aria-label="Next screen">
        <Chevron />
      </button>
    </div>
  );
});
