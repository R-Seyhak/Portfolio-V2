'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { PORTFOLIO } from '../data.js';

const Glyph = {
  chevron: (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
  ),
  eye: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.25 12s3.5-6.75 9.75-6.75S21.75 12 21.75 12s-3.5 6.75-9.75 6.75S2.25 12 2.25 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  download: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14" />
    </svg>
  ),
};

/**
 * The résumé's single entry point: one trigger that opens two described
 * actions, Preview and Download. It opens on click and follows the menu-button
 * keyboard model: Enter, Space or ↓ open it on the first action (↑ on the
 * last); ↑ ↓ Home End move between them; Esc closes and returns to the
 * trigger; Tab or a press anywhere outside simply closes it.
 */
export function ResumeMenu({ placement = 'down', active = true, tabIndex, triggerClassName = '', onIntent, onPreview }) {
  const { resume } = PORTFOLIO;
  const id = useId();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const itemRefs = useRef([]);
  const focusOnOpen = useRef(null);

  const focusItem = useCallback((i) => {
    const items = itemRefs.current.filter(Boolean);
    items[(i + items.length) % items.length]?.focus();
  }, []);

  const openAt = (i) => {
    focusOnOpen.current = i;
    onIntent?.();
    setOpen(true);
  };
  const close = useCallback((refocus) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  }, []);

  // Focus moves into the menu once it is visible.
  useEffect(() => {
    if (!open || focusOnOpen.current === null) return;
    focusItem(focusOnOpen.current);
    focusOnOpen.current = null;
  }, [open, focusItem]);

  // A press anywhere else closes it (without taking focus anywhere).
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  // Its container went away (e.g. the mobile menu closed): close with it.
  useEffect(() => { if (!active) setOpen(false); }, [active]);

  const onTriggerKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      openAt(e.key === 'ArrowDown' ? 0 : -1);
    }
  };

  const onKeyDown = (e) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();          // close only this, not the mobile menu around it
      close(true);
      return;
    }
    if (e.key === 'Tab') { setOpen(false); return; }
    const items = itemRefs.current.filter(Boolean);
    const i = items.indexOf(document.activeElement);
    if (i < 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); focusItem(i + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusItem(i - 1); }
    else if (e.key === 'Home') { e.preventDefault(); focusItem(0); }
    else if (e.key === 'End') { e.preventDefault(); focusItem(-1); }
    else if (e.key === ' ') { e.preventDefault(); items[i].click(); }
  };

  // Close first, then act. Preview hands focus to the dialog it opens; after a
  // download, focus returns to the trigger.
  const preview = (e) => {
    setOpen(false);
    onPreview?.(e, triggerRef.current);
  };
  const download = () => close(true);

  const menuId = `${id}-menu`;
  const triggerId = `${id}-trigger`;

  return (
    <span ref={wrapRef} className="rmenu-wrap" onKeyDown={onKeyDown}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        className={`rmenu-trigger ${triggerClassName}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        tabIndex={tabIndex}
        onClick={() => (open ? setOpen(false) : openAt(0))}
        onKeyDown={onTriggerKeyDown}
      >
        Résumé
        {Glyph.chevron}
      </button>

      <div
        id={menuId}
        role="menu"
        aria-labelledby={triggerId}
        className={`rmenu rmenu--${placement}`}
        data-open={open ? '' : undefined}
      >
        {/* The preview item is a real link to the PDF: Ctrl / ⌘-click still opens it in a new tab. */}
        <a
          ref={(el) => { itemRefs.current[0] = el; }}
          role="menuitem"
          tabIndex={-1}
          className="rmenu-item"
          href={resume.href}
          aria-labelledby={`${id}-p`}
          aria-describedby={`${id}-pd`}
          onClick={preview}
        >
          <span className="rmenu-icon">{Glyph.eye}</span>
          <span className="rmenu-text">
            <span id={`${id}-p`} className="rmenu-title">Preview Résumé</span>
            <span id={`${id}-pd`} className="rmenu-desc">View the PDF before downloading.</span>
          </span>
        </a>
        <div role="separator" className="rmenu-sep" />
        <a
          ref={(el) => { itemRefs.current[1] = el; }}
          role="menuitem"
          tabIndex={-1}
          className="rmenu-item rmenu-item--download"
          href={resume.href}
          download={resume.filename}
          aria-labelledby={`${id}-d`}
          aria-describedby={`${id}-dd`}
          onClick={download}
        >
          <span className="rmenu-icon">{Glyph.download}</span>
          <span className="rmenu-text">
            <span id={`${id}-d`} className="rmenu-title">Download Résumé</span>
            <span id={`${id}-dd`} className="rmenu-desc">Save a copy of my résumé.</span>
          </span>
        </a>
      </div>
    </span>
  );
}
