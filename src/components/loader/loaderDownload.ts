import * as THREE from 'three';
import type { useGLTF } from '@react-three/drei';
import type { LoaderTask } from './loader.config';
import { loaderDone, loaderProgress, takeDownload } from './loaderClient';

type ExtendLoader = NonNullable<Parameters<typeof useGLTF.preload>[3]>;

// Every model shares one GLTFLoader, so its own method is kept for each new wrapper.
const originals = new WeakMap<object, THREE.Loader['load']>();
/** How many of a task's files are still being decoded. */
const waiting = new Map<LoaderTask, number>();

/**
 * Lets the GLTF loader use the download the loading screen already started, so each model
 * is fetched once. If there isn't one (a direct link to another section), it loads the
 * normal way. The task is done when its last file has been decoded.
 */
export function fromLoadingScreen(task: LoaderTask): ExtendLoader {
  waiting.set(task, (waiting.get(task) ?? 0) + 1);
  return (loader) => {
    const load = (originals.get(loader) as typeof loader.load | undefined) ?? loader.load.bind(loader);
    originals.set(loader, load as THREE.Loader['load']);
    loader.load = (url, onLoad, onProgress, onError) => {
      const finish: typeof onLoad = (gltf) => {
        const left = (waiting.get(task) ?? 1) - 1;
        waiting.set(task, left);
        if (left <= 0) loaderDone(task);
        onLoad(gltf);
      };
      const download = takeDownload(url);
      if (!download) {
        load(
          url,
          finish,
          (event) => {
            loaderProgress(task, event.total > 0 ? (event.loaded / event.total) * 0.94 : null);
            onProgress?.(event);
          },
          onError,
        );
        return;
      }
      download.then(
        (bytes) => loader.parse(bytes, THREE.LoaderUtils.extractUrlBase(url), finish, onError),
        (error: unknown) => onError?.(error as ErrorEvent),
      );
    };
  };
}
