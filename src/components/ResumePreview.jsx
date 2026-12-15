'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PORTFOLIO } from '../data.js';
import { Icon } from './primitives.jsx';
import { loadPdfjs } from './resume/loadPdfjs.js';

const CLOSE_MS = 240;
const SLOW_MS = 8000;              // offer the direct links if loading drags on
const SETTLE_MS = 140;             // re-sharpen pages once zooming pauses
const CSS_UNITS = 96 / 72;         // PDF points → CSS pixels at 100 %
const FIT_MAX = 1.5;               // fitting to the width stops at 150 % (~1190 px): large, still easy to read
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
const STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
const MAX_CANVAS_PIXELS = 16777216;   // iOS Safari won't draw a larger canvas

const clampZoom = (z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
const nextStep = (z, dir) => (dir > 0
  ? STEPS.find((s) => s > z + 0.005) ?? MAX_ZOOM
  : [...STEPS].reverse().find((s) => s < z - 0.005) ?? MIN_ZOOM);
const prettyUrl = (url) => url.replace(/^(https?:\/\/(www\.)?|mailto:)/i, '').replace(/\/$/, '');

const Glyph = {
  minus: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14" /></svg>,
  plus: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>,
  arrow: <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v14M6 12l6 6 6-6" /></svg>,
  up: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>,
  down: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>,
};

/**
 * The page's web and mail links, as boxes in percent of the page so they
 * scale with it. Links are a nicety: if reading them fails, the page still shows.
 */
async function linksOf(page, viewport, pdfjs) {
  try {
    const annotations = await page.getAnnotations({ intent: 'display' });
    return annotations
      .filter((a) => a.annotationType === pdfjs.AnnotationType.LINK && /^(https?:|mailto:)/i.test(a.url ?? ''))
      .map((a) => {
        const [x1, y1] = viewport.convertToViewportPoint(a.rect[0], a.rect[1]);
        const [x2, y2] = viewport.convertToViewportPoint(a.rect[2], a.rect[3]);
        return {
          href: a.url,
          left: (Math.min(x1, x2) / viewport.width) * 100,
          top: (Math.min(y1, y2) / viewport.height) * 100,
          width: (Math.abs(x2 - x1) / viewport.width) * 100,
          height: (Math.abs(y2 - y1) / viewport.height) * 100,
        };
      });
  } catch {
    return [];
  }
}

/** Where a zoom should stay put: a point on a page, kept under the same spot on screen. */
function captureAnchor(scroller, pages, point) {
  const els = pages.filter(Boolean);
  if (!els.length) return null;
  const box = scroller.getBoundingClientRect();
  const x = point?.x ?? box.left + scroller.clientWidth / 2;
  const y = point?.y ?? box.top + scroller.clientHeight / 2;
  const el = els.find((p) => p.getBoundingClientRect().bottom >= y) ?? els[els.length - 1];
  const r = el.getBoundingClientRect();
  return { el, x, y, fx: (x - r.left) / r.width, fy: (y - r.top) / r.height };
}

/**
 * Résumé preview: a full-window reading view in a modal <dialog> (focus stays
 * inside, Esc closes). A fixed toolbar carries the title, page position, zoom,
 * the download and Close; the pages sit centred below it. Each page is a
 * canvas with pdf.js's invisible text layer on top, so the text can be read
 * aloud, selected and found with Ctrl+F; the PDF's own links stay clickable.
 */
export default function ResumePreview({ reduced, onClose }) {
  const { person, resume } = PORTFOLIO;
  const dlgRef = useRef(null);
  const docRef = useRef(null);
  const pagesRef = useRef(null);
  const pageEls = useRef([]);
  const canvasSlots = useRef([]);
  const textSlots = useRef([]);
  const textLayers = useRef([]);
  const pdfjsRef = useRef(null);
  const anchor = useRef(null);
  const drawn = useRef(false);
  const closing = useRef(false);
  const closed = useRef(false);

  const [pdf, setPdf] = useState(null);          // { pages: [{ proxy, width, height, links }] }
  const [failed, setFailed] = useState(false);
  const [slow, setSlow] = useState(false);
  const [zoom, setZoom] = useState({ value: 1, fit: true, user: false });
  const [page, setPage] = useState(1);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const finish = useCallback(() => {
    if (closed.current) return;
    closed.current = true;
    if (dlgRef.current?.open) dlgRef.current.close();
    onClose();
  }, [onClose]);

  const requestClose = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    if (reduced) { finish(); return; }
    dlgRef.current.setAttribute('data-closing', '');
    setTimeout(finish, CLOSE_MS);
  }, [finish, reduced]);

  // Open as a modal: the rest of the page turns inert, and the page area takes
  // focus so the arrow keys, Page Up / Down and Space scroll the document.
  useLayoutEffect(() => {
    const dlg = dlgRef.current;
    if (!dlg.open) dlg.showModal();
    docRef.current?.focus({ preventScroll: true });
  }, []);

  // Lock the page behind the sheet without shifting its layout. A passive
  // effect on purpose: opening from the mobile menu closes that menu in the
  // same commit, and its lock must be released before this one is taken.
  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;
    const prev = { overflow: body.style.overflow, gutter: root.style.scrollbarGutter };
    root.style.scrollbarGutter = 'stable';
    body.style.overflow = 'hidden';
    return () => {
      body.style.overflow = prev.overflow;
      root.style.scrollbarGutter = prev.gutter;
    };
  }, []);

  // Esc closes with the exit animation. A close the browser forces by itself
  // (Esc pressed twice in a row, say) still tidies up through `finish`.
  useEffect(() => {
    const dlg = dlgRef.current;
    const onCancel = (e) => { e.preventDefault(); requestClose(); };
    dlg.addEventListener('cancel', onCancel);
    dlg.addEventListener('close', finish);
    return () => {
      dlg.removeEventListener('cancel', onCancel);
      dlg.removeEventListener('close', finish);
    };
  }, [requestClose, finish]);

  /** The zoom at which the widest page fills the reading column (capped). */
  const fitWidth = useCallback((pages) => {
    const sc = docRef.current;
    const inner = pagesRef.current;
    if (!sc || !inner || !pages.length) return 1;
    const cs = getComputedStyle(inner);
    const room = sc.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const widest = Math.max(...pages.map((p) => p.width));
    return clampZoom(Math.min(FIT_MAX, room / widest));
  }, []);

  // Load pdf.js and the document; collect each page's size and links.
  useEffect(() => {
    let cancelled = false;
    let task = null;
    const slowTimer = setTimeout(() => setSlow(true), SLOW_MS);
    (async () => {
      try {
        const pdfjs = await loadPdfjs();
        if (cancelled) return;
        pdfjsRef.current = pdfjs;
        task = pdfjs.getDocument({
          url: resume.href,
          isEvalSupported: false,
          verbosity: pdfjs.VerbosityLevel.ERRORS,
        });
        const doc = await task.promise;
        const pages = await Promise.all(Array.from({ length: doc.numPages }, async (_, i) => {
          const proxy = await doc.getPage(i + 1);
          const vp = proxy.getViewport({ scale: CSS_UNITS });
          return { proxy, width: vp.width, height: vp.height, links: await linksOf(proxy, vp, pdfjs) };
        }));
        if (cancelled) return;
        setZoom({ value: fitWidth(pages), fit: true, user: false });
        setPdf({ pages });
      } catch (err) {
        if (cancelled) return;
        console.error('Résumé preview could not load the PDF:', err);
        setFailed(true);
      } finally {
        clearTimeout(slowTimer);
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(slowTimer);
      task?.destroy();
    };
  }, [resume.href, fitWidth]);

  // While fitted to the width, follow the window (rotation, resizing).
  useEffect(() => {
    const sc = docRef.current;
    if (!pdf || !sc) return;
    const ro = new ResizeObserver(() => {
      if (!zoomRef.current.fit) return;
      const value = fitWidth(pdf.pages);
      if (Math.abs(value - zoomRef.current.value) > 0.001) setZoom({ value, fit: true, user: false });
    });
    ro.observe(sc);
    return () => ro.disconnect();
  }, [pdf, fitWidth]);

  const zoomTo = useCallback((value, point) => {
    const sc = docRef.current;
    const z = clampZoom(value);
    if (!sc || Math.abs(z - zoomRef.current.value) < 0.001) return;
    anchor.current = captureAnchor(sc, pageEls.current, point);
    const next = { value: z, fit: false, user: true };
    zoomRef.current = next;   // a pinch sends several events per frame: each builds on the last
    setZoom(next);
  }, []);

  const fitToWidth = useCallback(() => {
    if (!pdf) return;
    anchor.current = captureAnchor(docRef.current, pageEls.current);
    const next = { value: fitWidth(pdf.pages), fit: true, user: true };
    zoomRef.current = next;
    setZoom(next);
  }, [pdf, fitWidth]);

  // Keep the anchored point where it was on screen as the pages resize.
  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    const sc = docRef.current;
    if (!a || !sc || !a.el.isConnected) return;
    const r = a.el.getBoundingClientRect();
    sc.scrollLeft += r.left + a.fx * r.width - a.x;
    sc.scrollTop += r.top + a.fy * r.height - a.y;
  }, [zoom.value]);

  // Text layers: built once, then rescaled through --total-scale-factor.
  useEffect(() => {
    const pdfjs = pdfjsRef.current;
    if (!pdf || !pdfjs) return;
    const slots = textSlots.current;
    const layers = pdf.pages.map((p, i) => {
      if (!slots[i]) return null;
      const entry = {
        done: false,
        layer: new pdfjs.TextLayer({
          textContentSource: p.proxy.streamTextContent({ includeMarkedContent: true, disableNormalization: true }),
          container: slots[i],
          viewport: p.proxy.getViewport({ scale: zoomRef.current.value * CSS_UNITS }),
        }),
      };
      entry.layer.render().then(() => {
        entry.done = true;
        entry.layer.update({ viewport: p.proxy.getViewport({ scale: zoomRef.current.value * CSS_UNITS }) });
      }).catch(() => {});
      return entry;
    });
    textLayers.current = layers;
    return () => {
      layers.forEach((t) => t?.layer.cancel());
      textLayers.current = [];
      slots.forEach((el) => el?.replaceChildren());
    };
  }, [pdf]);

  // Draw each page at the current zoom. While zooming, the previous drawing
  // stretches with its page; a sharp one replaces it once zooming pauses.
  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    const tasks = new Set();
    const scale = zoom.value * CSS_UNITS;

    const draw = async () => {
      for (const [i, p] of pdf.pages.entries()) {
        const slot = canvasSlots.current[i];
        if (cancelled || !slot) return;
        const viewport = p.proxy.getViewport({ scale });
        const ratio = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_CANVAS_PIXELS / (viewport.width * viewport.height)));
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(viewport.width * ratio);
        canvas.height = Math.floor(viewport.height * ratio);
        // pdf.js asks for an opaque canvas, and Chrome draws text on one with
        // subpixel (LCD) smoothing: coloured fringes that tint thin body text
        // blue. A canvas with alpha gets greyscale smoothing, true to the PDF;
        // pdf.js still paints the white page first. pdf.js reuses this context
        // (getContext returns the first one made), and passing it keeps the
        // render on this thread, where that holds.
        const canvasContext = canvas.getContext('2d', { alpha: true, willReadFrequently: true });
        const task = p.proxy.render({
          canvasContext,
          viewport,
          transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
        });
        tasks.add(task);
        try {
          await task.promise;
        } catch {
          canvas.width = canvas.height = 0;
          return;                                   // cancelled by a newer zoom
        } finally {
          tasks.delete(task);
        }
        if (cancelled) { canvas.width = canvas.height = 0; return; }
        const old = slot.firstElementChild;
        slot.replaceChildren(canvas);
        if (old) old.width = old.height = 0;        // hand the memory back promptly (iOS)
        slot.setAttribute('data-ready', '');
        drawn.current = true;
        const text = textLayers.current[i];
        if (text?.done) text.layer.update({ viewport });
      }
    };

    const timer = setTimeout(draw, drawn.current ? SETTLE_MS : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      tasks.forEach((t) => t.cancel());
    };
  }, [pdf, zoom.value]);

  // Pinch to zoom: ctrl + wheel (trackpads in Chrome, Edge and Firefox, and
  // Ctrl + mouse wheel), two-finger touch, and Safari's own gesture events.
  useEffect(() => {
    const sc = docRef.current;
    if (!sc || !pdf) return;

    const onWheel = (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const z = zoomRef.current.value;
      // A mouse-wheel notch moves one step; a pinch follows the fingers.
      zoomTo(Math.abs(dy) >= 40 ? nextStep(z, -Math.sign(dy)) : z * Math.exp(-dy / 100), { x: e.clientX, y: e.clientY });
    };

    let pinch = null;
    const spread = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const centre = (t) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
    const onTouchStart = (e) => {
      pinch = e.touches.length === 2 ? { d: spread(e.touches) || 1, z: zoomRef.current.value } : null;
    };
    const onTouchMove = (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      zoomTo(pinch.z * (spread(e.touches) / pinch.d), centre(e.touches));
    };
    const onTouchEnd = (e) => { if (e.touches.length < 2) pinch = null; };

    let gestureStart = 1;
    const onGestureStart = (e) => { e.preventDefault(); gestureStart = zoomRef.current.value; };
    const onGestureChange = (e) => { e.preventDefault(); zoomTo(gestureStart * e.scale, { x: e.clientX, y: e.clientY }); };
    const desktopSafari = navigator.maxTouchPoints === 0;   // iPhone / iPad use the touch path

    sc.addEventListener('wheel', onWheel, { passive: false });
    sc.addEventListener('touchstart', onTouchStart, { passive: true });
    sc.addEventListener('touchmove', onTouchMove, { passive: false });
    sc.addEventListener('touchend', onTouchEnd);
    sc.addEventListener('touchcancel', onTouchEnd);
    if (desktopSafari) {
      sc.addEventListener('gesturestart', onGestureStart);
      sc.addEventListener('gesturechange', onGestureChange);
    }
    return () => {
      sc.removeEventListener('wheel', onWheel);
      sc.removeEventListener('touchstart', onTouchStart);
      sc.removeEventListener('touchmove', onTouchMove);
      sc.removeEventListener('touchend', onTouchEnd);
      sc.removeEventListener('touchcancel', onTouchEnd);
      sc.removeEventListener('gesturestart', onGestureStart);
      sc.removeEventListener('gesturechange', onGestureChange);
    };
  }, [pdf, zoomTo]);

  // The page in view: the last one whose top edge has passed 40 % of the way
  // down the reading area (or the last page, once scrolled to the end).
  useEffect(() => {
    const sc = docRef.current;
    if (!sc || !pdf) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const line = sc.getBoundingClientRect().top + sc.clientHeight * 0.4;
      let current = 1;
      pageEls.current.forEach((el, i) => {
        if (el && el.getBoundingClientRect().top <= line) current = i + 1;
      });
      if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2) current = pdf.pages.length;
      setPage(current);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(measure); };
    measure();
    sc.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      sc.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [pdf]);

  const goToPage = useCallback((n) => {
    const sc = docRef.current;
    const el = pageEls.current[n - 1];
    if (!sc || !el) return;
    const gap = parseFloat(getComputedStyle(pagesRef.current).paddingTop) || 0;
    const top = sc.scrollTop + el.getBoundingClientRect().top - sc.getBoundingClientRect().top - gap;
    sc.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
  }, [reduced]);

  // Ctrl / ⌘ with + − 0 zoom the document, as in any PDF reader.
  const onKeyDown = (e) => {
    if (!pdf || !(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (e.key === '=' || e.key === '+') { e.preventDefault(); zoomTo(nextStep(zoomRef.current.value, 1)); }
    else if (e.key === '-') { e.preventDefault(); zoomTo(nextStep(zoomRef.current.value, -1)); }
    else if (e.key === '0') { e.preventDefault(); fitToWidth(); }
  };

  // Quick repeated clicks on the toolbar count as double / triple clicks,
  // which would select (and tint) the résumé's text. Nothing here selects.
  const noMultiClickSelect = (e) => { if (e.detail > 1) e.preventDefault(); };

  const count = pdf?.pages.length ?? 0;
  const pct = Math.round(zoom.value * 100);
  const fallback = (
    <>
      <a href={resume.href} target="_blank" rel="noopener">Open the PDF</a>
      {' or '}
      <a href={resume.href} download={resume.filename}>download it</a>
    </>
  );

  return (
    <dialog
      ref={dlgRef}
      className="sc rv"
      aria-labelledby="rv-title"
      data-native-scroll
      onKeyDown={onKeyDown}
    >
      <div className="sc-sheet rv-sheet">
        <header className="rv-bar" onMouseDown={noMultiClickSelect}>
          <div className="rv-head">
            <p className="rv-kicker">Résumé</p>
            <div className="rv-headline">
              <h2 id="rv-title" className="rv-title">{person.name}</h2>
              <span className="rv-meta">{count ? `${count} ${count === 1 ? 'page' : 'pages'} · PDF` : 'PDF'}</span>
            </div>
          </div>

          <div className="rv-tools">
            {count > 1 && (
              <>
                <div className="rv-group rv-pager" role="group" aria-label="Pages">
                  <button
                    type="button"
                    className="rv-btn rv-pager-btn"
                    onClick={() => goToPage(page - 1)}
                    disabled={page <= 1}
                    aria-label="Previous page"
                  >
                    {Glyph.up}
                  </button>
                  <span className="rv-value rv-page-no">
                    <span aria-hidden="true">{page}<span className="rv-slash">/</span>{count}</span>
                    <span className="sr-only">Page {page} of {count}</span>
                  </span>
                  <button
                    type="button"
                    className="rv-btn rv-pager-btn"
                    onClick={() => goToPage(page + 1)}
                    disabled={page >= count}
                    aria-label="Next page"
                  >
                    {Glyph.down}
                  </button>
                </div>
                <span className="rv-sep rv-sep--pager" aria-hidden="true" />
              </>
            )}
            <div className="rv-group" role="group" aria-label="Zoom">
              <button
                type="button"
                className="rv-btn"
                onClick={() => zoomTo(nextStep(zoom.value, -1))}
                disabled={!pdf || zoom.value <= MIN_ZOOM + 0.001}
                aria-label="Zoom out"
              >
                {Glyph.minus}
              </button>
              <button
                type="button"
                className="rv-value rv-zval"
                onClick={fitToWidth}
                disabled={!pdf}
                aria-label={`${pct}%, fit to width`}
                title="Fit to width"
              >
                {pct}%
              </button>
              <button
                type="button"
                className="rv-btn"
                onClick={() => zoomTo(nextStep(zoom.value, 1))}
                disabled={!pdf || zoom.value >= MAX_ZOOM - 0.001}
                aria-label="Zoom in"
              >
                {Glyph.plus}
              </button>
            </div>
            <span className="rv-sep" aria-hidden="true" />
            <a className="rv-download" href={resume.href} download={resume.filename}>
              <span>Download<span className="rv-download-ext"> PDF</span></span>
              {Glyph.arrow}
            </a>
            <span className="rv-sep" aria-hidden="true" />
          </div>

          <button type="button" className="sc-close" onClick={requestClose} aria-label="Close résumé preview">
            <span className="sc-close-text">Close</span>
            <kbd>Esc</kbd>
            <span className="sc-close-icon"><Icon.close /></span>
          </button>
        </header>

        <p className="sr-only" aria-live="polite">{zoom.user ? `Zoom ${pct}%` : ''}</p>

        <div
          ref={docRef}
          className="rv-doc"
          tabIndex={0}
          role="region"
          aria-label={count ? `Résumé, ${count} ${count === 1 ? 'page' : 'pages'}` : 'Résumé'}
          aria-busy={!pdf && !failed}
        >
          <div ref={pagesRef} className="rv-pages" data-loading={pdf ? undefined : ''}>
            {pdf ? pdf.pages.map((p, i) => (
              <div
                key={i}
                ref={(el) => { pageEls.current[i] = el; }}
                className="rv-page"
                role="group"
                aria-label={`Page ${i + 1} of ${count}`}
                style={{
                  width: Math.floor(p.width * zoom.value),
                  height: Math.floor(p.height * zoom.value),
                  '--total-scale-factor': zoom.value * CSS_UNITS,
                }}
              >
                <div ref={(el) => { canvasSlots.current[i] = el; }} className="rv-canvas" aria-hidden="true" />
                <div ref={(el) => { textSlots.current[i] = el; }} className="textLayer" />
                {p.links.map((l, k) => (
                  <a
                    key={k}
                    className="rv-link"
                    href={l.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${prettyUrl(l.href)} (opens in a new tab)`}
                    style={{ left: `${l.left}%`, top: `${l.top}%`, width: `${l.width}%`, height: `${l.height}%` }}
                  />
                ))}
              </div>
            )) : (
              <div className="rv-page rv-ghost" role={failed ? 'alert' : 'status'}>
                {failed ? (
                  <p>The preview couldn’t load here.<br />{fallback}.</p>
                ) : (
                  <p>
                    Loading the résumé…
                    {slow && <span className="rv-ghost-hint">Taking a while? {fallback}.</span>}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
