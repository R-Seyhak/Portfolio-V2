/** Asks the Projects section to show one project. It answers with preventDefault. */
export const SHOW_PROJECT = 'portfolio:show-project';

type Click = {
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  preventDefault: () => void;
};

/**
 * Click handler for links to `#projects`. The pinned stage below the heading is empty
 * until it's reached, so this goes straight to the first project, or to the one named.
 * Without the section, or with a modifier key held, the link works as usual.
 */
export function openProjects(event: Click, id?: string) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const track = document.querySelector('#projects .pj-track');
  if (!track) return;
  const shown = id
    ? !window.dispatchEvent(new CustomEvent(SHOW_PROJECT, { detail: id, cancelable: true }))
    : false;
  event.preventDefault();
  if (!shown) {
    window.scrollTo({ top: track.getBoundingClientRect().top + window.scrollY });
    track.querySelector<HTMLElement>('.pj-shot-open')?.focus({ preventScroll: true });
  }
  window.history.pushState(null, '', '#projects');
}
