'use client';

import { useRef } from 'react';
import { PORTFOLIO } from '../data.js';
import { openProjects } from './projectLinks';
import { StudioStage } from './studio/StudioStage';

const ArrowUpRight = ({ size = 12 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
);

export function Hero({ onOpenCmdK }) {
  const { person } = PORTFOLIO;
  const heroRef = useRef(null);

  return (
    <section id="home" ref={heroRef} className="hero relative overflow-hidden">
      <div className="hero-scene">
        <div className="hero-intro">
          <p className="hero-eyebrow">Welcome to my little corner.</p>
          <h1 className="hero-title">
            Rith Seyhak.
            <em>Always building.</em>
          </h1>
          <p className="hero-lede">Software engineer. Curious by nature.</p>

          <a className="hero-btn hero-btn--primary" href="#projects" onClick={(event) => openProjects(event)}>
            Explore my work <ArrowUpRight size={15} />
          </a>

          <div className="hero-links">
            <a className="hero-link" href="#contact">Get in touch</a>
            <a className="hero-link" href={person.github} target="_blank" rel="noreferrer">
              GitHub <ArrowUpRight />
            </a>
            <a className="hero-link" href={person.linkedin} target="_blank" rel="noreferrer">
              LinkedIn <ArrowUpRight />
            </a>
            {/* Hidden from 1024px, where the header has "Jump to". On smaller screens this is
                the only way to the palette, and so to the themes. */}
            <button type="button" className="hero-link hero-link--palette" onClick={onOpenCmdK}>Explore this site</button>
          </div>
        </div>

        <StudioStage trackRef={heroRef} />
      </div>

      <div className="section-container">
        <div className="hero-marquee pt-5 border-t border-line">
          <div className="hero-marquee-track inline-flex animate-marquee font-display text-[20px] sm:text-[24px] md:text-[28px] font-normal text-ink-3 tracking-[-0.02em]">
            <span className="italic mr-10">full-stack</span>
            <span className="italic mr-10">mobile</span>
            <span className="italic mr-10">UI design</span>
            <span className="italic mr-10">problem solving</span>
            <span className="italic mr-10">full-stack</span>
            <span className="italic mr-10">mobile</span>
            <span className="italic mr-10">UI design</span>
            <span className="italic mr-10">problem solving</span>
          </div>
        </div>
      </div>
    </section>
  );
}
