import { useSyncExternalStore } from 'react';
import type { LoaderTask } from './loader.config';

interface SiteLoaderApi {
  revealed: boolean;
  /** The model downloads the loader started, by address. */
  files: Record<string, Promise<ArrayBuffer> | undefined>;
  cancelFiles: () => void;
  /** A task's real progress (0..1), or null if its size is unknown. */
  progress: (task: LoaderTask, fraction: number | null) => void;
  done: (...tasks: LoaderTask[]) => void;
  onReveal: (callback: () => void) => () => void;
}

declare global {
  interface Window {
    __siteLoader?: SiteLoaderApi;
  }
}

const loader = () => (typeof window === 'undefined' ? undefined : window.__siteLoader);

export const loaderProgress = (task: LoaderTask, fraction: number | null) =>
  loader()?.progress(task, fraction);

export const loaderDone = (...tasks: LoaderTask[]) => loader()?.done(...tasks);

export const isSiteRevealed = () => loader()?.revealed ?? true;

/** Hands over one of the loader's downloads, once, so no file is fetched twice. */
export function takeDownload(url: string) {
  const files = loader()?.files;
  const download = files?.[url] ?? null;
  if (files) delete files[url];
  return download;
}

export const cancelModelDownloads = () => loader()?.cancelFiles();

const subscribe = (callback: () => void) => loader()?.onReveal(callback) ?? (() => undefined);

/** True once the loading screen has started to fade away. */
export function useSiteRevealed() {
  return useSyncExternalStore(subscribe, isSiteRevealed, () => false);
}
