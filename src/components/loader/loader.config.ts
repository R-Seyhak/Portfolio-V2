/** Everything the loading screen waits for, and each item's share of the progress bar. */
export const LOADER_WEIGHTS = {
  app: 10,
  fonts: 5,
  code: 15,
  model: 40,
  studio: 20,
  scene: 10,
} as const;

export type LoaderTask = keyof typeof LOADER_WEIGHTS;

export const FONT_STYLESHEET =
  'https://fonts.googleapis.com/css2?family=Fredoka:wght@600&family=Nunito:wght@400..700&family=DM+Mono:wght@500&family=Fraunces:ital,opsz,wght@0,72,600;1,72,500&display=swap';

export const LOADER_CONFIG = {
  weights: LOADER_WEIGHTS,
  fontHref: FONT_STYLESHEET,
  /** The first screen's typefaces. The reveal waits for these, up to fontTimeoutMs. */
  fontFaces: [
    '600 60px Fredoka', '500 18px "DM Mono"',
    '400 17px Nunito', '600 17px Nunito',
  ],
  fontTimeoutMs: 3000,
  /** Shows the loader's text in the fallback font if the web font is slow. */
  typeDelayMs: 450,
  /** Longest a visitor can wait before the portfolio is shown anyway. */
  maxWaitMs: 10000,
  /** Extra time after a background tab becomes visible at the deadline. */
  graceMs: 1500,
  /** Avoids a one-frame flash on fast repeat visits. */
  minVisibleMs: 550,
  /** How long 100% stays on screen. */
  holdMs: 320,
  fadeMs: 650,
  fadeReducedMs: 160,
  /** Downloaded early, at low priority. Each task's bytes add up to its progress. */
  downloads: {
    model: ['/models/rith-avatar.glb'],
    studio: ['/studio/rith-studio.glb', '/studio/rith-studio-animations.glb'],
  },
} as const;
