// pdf.js (library + worker, ~550 KB gzipped) is fetched only when the résumé
// preview is about to open, so it adds nothing to the portfolio's own load.
// The legacy build carries the polyfills older iOS Safari versions need.
let pending = null;

export function loadPdfjs() {
  if (!pending) {
    pending = import('pdfjs-dist/legacy/build/pdf.min.mjs').then((pdfjs) => {
      // One long-lived worker, reused if the preview is opened again.
      if (!pdfjs.GlobalWorkerOptions.workerPort && typeof Worker !== 'undefined') {
        pdfjs.GlobalWorkerOptions.workerPort = new Worker(
          new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url),
          { type: 'module' },
        );
      }
      return pdfjs;
    });
    pending.catch(() => { pending = null; });   // a failed load can be retried
  }
  return pending;
}
