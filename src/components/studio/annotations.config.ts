import layout from './studio.layout.json';

/**
 * The handwritten notes beside the props: what they say, where they hold on, and where
 * the text goes. One entry per object, and the only place to tune any of it.
 *
 * To move a label, change `x` and `y` in `places`. To move the dot, change `at`, then
 * give `still` the same point in the reference frame.
 */
export type AnnotationId =
  | 'avatar'
  | 'chair'
  | 'screenLeft'
  | 'screenRight'
  | 'books'
  | 'pinboard'
  | 'phone'
  | 'controller'
  | 'lamp'
  | 'mug'
  | 'plant';

/**
 * Where the line ends, in CSS pixels from the dot: x to the right and y down. The text
 * starts there and runs on in the same direction.
 */
export interface Place {
  x: number;
  y: number;
}

export interface Hold {
  /** The mesh, group or bone that carries the anchor, by its name in the model. */
  node: string;
  /** The anchor in that object's own axes, in metres. */
  at: readonly [number, number, number];
  /** The same point in the reference frame, for the still picture without 3D. */
  still: readonly [number, number];
  /** The preferred place first, then the alternatives in order. */
  places: readonly Place[];
  /** Two short lines before one long one, where a long line would run into the page's text. */
  twoLines?: true;
}

export interface Annotation extends Hold {
  label: string;
  /** Used when the full text has no room, even on two lines. */
  compact: string;
  /** What screen readers say. It contains the visible label. */
  name: string;
  /** Leads somewhere, so the label ends in an arrow. */
  href?: string;
  /** The project that `#projects` opens at. */
  project?: string;
  /** What brightens, if that is more than `node`. */
  glow?: readonly string[];
  /** Changes while the avatar is up and its chair is pushed back. */
  away?: Partial<Hold>;
  /** There is nothing to press here, so it only gets a label with LABEL_DECORATION on. */
  decorative?: true;
}

/** The mug and the plant do nothing when pressed, and stay unlabelled unless this is true. */
export const LABEL_DECORATION: boolean = false;

export const ANNOTATIONS: Record<AnnotationId, Annotation> = {
  avatar: {
    label: 'Psst... give me a tap.',
    compact: 'Give me a tap.',
    name: 'Psst... give me a tap.',
    // At the desk there are screens on both sides of the head, so the line leaves from the arm.
    node: 'RightUpperArm',
    at: [0.054, 0.195, -0.017],
    still: [1436, 895],
    glow: ['mesh_0'],
    places: [{ x: 34, y: 78 }, { x: 40, y: 120 }, { x: -120, y: 130 }],
    twoLines: true,
    away: {
      node: 'Head',
      at: [-0.18, 0.248, 0.058],
      still: [988, 594],
      places: [{ x: -44, y: -26 }, { x: -46, y: 6 }, { x: 60, y: -60 }],
    },
  },
  chair: {
    label: 'Where the magic happens.',
    compact: 'Magic happens.',
    name: 'Where the magic happens.',
    node: 'ChairSwivel',
    at: [0.183, 0.44, -0.172],
    still: [1196, 915],
    glow: ['Chair'],
    places: [{ x: -46, y: 64 }, { x: -46, y: 110 }, { x: -60, y: 20 }],
    away: { places: [{ x: 60, y: 40 }, { x: -60, y: 60 }] },
  },
  screenLeft: {
    label: 'See what I’ve built',
    compact: 'What I’ve built',
    name: 'See what I’ve built: my projects',
    href: '#projects',
    node: 'MonitorLeft',
    at: [0.389, 0.663, -0.008],
    still: [1115, 435],
    places: [{ x: -58, y: -28 }, { x: -52, y: 14 }, { x: -40, y: -44 }],
  },
  screenRight: {
    label: 'Peek behind the code',
    compact: 'Behind the code',
    name: 'Peek behind the code: the technologies I use',
    href: '#skills',
    node: 'MonitorRight',
    at: [-0.361, 0.68, 0.013],
    still: [1805, 576],
    places: [{ x: 48, y: -74 }, { x: 40, y: -110 }, { x: 44, y: -40 }],
  },
  books: {
    label: 'Always learning something new.',
    compact: 'Always learning.',
    name: 'Always learning something new. My education',
    href: '#education',
    node: 'Shelf',
    at: [1.415, 1.342, 0.8],
    still: [1046, 297],
    glow: ['Shelf', 'Books', 'ShelfPlant'],
    places: [{ x: -52, y: -22 }, { x: -50, y: 18 }, { x: -40, y: 44 }],
  },
  pinboard: {
    label: 'A little about me',
    compact: 'About me',
    name: 'A little about me: read more',
    href: '#about',
    node: 'Pinboard',
    at: [0.56, -0.2, -0.039],
    still: [1347, 352],
    places: [{ x: -34, y: 14 }, { x: -40, y: -40 }, { x: -44, y: -120 }],
  },
  phone: {
    label: 'Something for your pocket',
    compact: 'For your pocket',
    name: 'Something for your pocket: PhumiYerng, a mobile app',
    href: '#projects',
    project: 'phumiyerng',
    node: 'Phone',
    at: [0.038, 0.161, 0.043],
    still: [1075, 687],
    places: [{ x: -58, y: -14 }, { x: -60, y: 8 }, { x: -110, y: 24 }],
    twoLines: true,
  },
  controller: {
    label: 'I make games, too',
    compact: 'I make games',
    name: 'I make games, too: FrostGuard, a tower-defense game',
    href: '#projects',
    project: 'frostguard',
    node: 'Controller',
    // Its front edge: the lamp and the screen fill the space above it, and the floor below is free.
    at: [0.044, 0.005, -0.022],
    still: [1665, 904],
    places: [{ x: 70, y: -80 }, { x: -24, y: 72 }, { x: 60, y: 90 }],
  },
  lamp: {
    label: 'Working late again?',
    compact: 'Working late?',
    name: 'Working late again? Late-night lighting',
    node: 'LampShade',
    at: [-0.03, 0.03, -0.03],
    still: [1816, 710],
    glow: ['Lamp'],
    places: [{ x: 40, y: -120 }, { x: 40, y: -160 }, { x: 46, y: -40 }],
  },
  mug: {
    label: 'My unofficial power source.',
    compact: 'My power source.',
    name: 'My unofficial power source.',
    node: 'Mug',
    at: [0.033, 0.081, 0.014],
    still: [1139, 741],
    // The phone stands to its upper left, so this one gets its words and dot without a line.
    places: [{ x: -90, y: -40 }, { x: -110, y: 20 }],
    decorative: true,
  },
  plant: {
    label: 'Still alive, surprisingly.',
    compact: 'Still alive.',
    name: 'Still alive, surprisingly.',
    node: 'Plant',
    at: [0.344, 0.877, -0.036],
    still: [1851, 788],
    places: [{ x: -40, y: -40 }, { x: 40, y: -60 }],
    decorative: true,
  },
};

/** Milliseconds, except `rise`, which is how far the text moves up as it appears, in pixels. */
export const REVEAL = { intent: 100, dot: 100, line: 300, text: 220, rise: 5, arrow: 170, exit: 170 } as const;

/**
 * Pixels. `gap` is between the end of the line and the words. Around the words, `clearance`
 * is kept to objects, or `tight` when that's all there is. The page's own text gets more room
 * beside it than below, because a label on the same line would read as part of the sentence.
 */
export const SPACING = { gap: 8, clearance: 14, tight: 8, text: { beside: 24, below: 9 }, line: 5, edge: 14 } as const;

/** How much an object brightens under its label: its own colours, plus a little light for dark ones. */
export const GLOW = { gain: 0.1, lift: 0.018 } as const;

export type OutlineName = keyof typeof layout.outlines;
/** The outline of each thing in the reference frame. build_layout.py writes them from the model. */
export const OUTLINES = layout.outlines as unknown as Record<OutlineName, readonly (readonly [number, number])[]>;

/** A label may lie on these if there is no room elsewhere: they are flat, and hold nothing to read. */
export const SURFACES: ReadonlySet<OutlineName> = new Set<OutlineName>(['rugLeft', 'rugBack', 'rugRight', 'deskTop']);
/** Pale in every light, so words on them are dark whatever the theme. */
export const PALE_GROUND: readonly OutlineName[] = ['rug', 'deskTop'];
/** From this density on, 0 to 1, the night behind the words needs pale ink. Both inks read equally well there. */
export const NIGHT_INK = 0.64;
/** Between this density and NIGHT_INK the wall is mid-grey, so the line and the arrow need a deep blue. */
export const DUSK = 0.18;
/** Lines stay off these as well as off text. */
export const NEVER_CROSSED: ReadonlySet<OutlineName> = new Set<OutlineName>([
  'screenLeft',
  'screenRight',
  'pinboard',
  'print',
  'head',
  'headAway',
]);
