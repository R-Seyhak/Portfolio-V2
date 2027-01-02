import * as THREE from 'three';

/**
 * What the monitor shows: this site's own first screen, taken apart. Every box, name, class
 * and type below is the page's own, measured at 1280 × 800.
 */
export type ScreenView = 'page' | 'structure' | 'style' | 'press' | 'types' | 'components' | 'project' | 'files' | 'classes';

/** Technologies without a view of their own show the whole page. */
export const VIEW_OF: Record<string, ScreenView> = {
  HTML: 'structure',
  CSS: 'style',
  JavaScript: 'press',
  TypeScript: 'types',
  React: 'components',
  Angular: 'project',
  'Next.js': 'files',
  'Tailwind CSS': 'classes',
};

const WIDTH = 1280;
const HEIGHT = 800;
const PAPER = '#faf8f3';
const INK = '#1d1a16';
const QUIET = '#6d675e';
const BLUE = '#1a63b8';
const WASH = '#e9f0f8';
/** The same wash, thin enough to see the page through. */
const TINT = 'rgba(26, 99, 184, .1)';
const CODE = '#23262f';
const DISPLAY = 'Fredoka, ui-rounded, system-ui, sans-serif';
const SANS = 'Nunito, ui-rounded, system-ui, sans-serif';
const MONO = '"DM Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace';

type Rect = readonly [x: number, y: number, width: number, height: number];
interface Block {
  tag: string;
  at: Rect;
  /** Where its label goes. */
  label: readonly [number, number];
  /** Holds the others, so it is only ever an outline. */
  outer?: true;
}
const BLOCKS: Block[] = [
  { tag: '<section>', at: [8, 66, 1264, 726], label: [40, 752], outer: true },
  { tag: '<header>', at: [8, 6, 1264, 52], label: [560, 33] },
  { tag: '<nav>', at: [22, 262, 58, 276], label: [36, 566] },
  { tag: '<h1>', at: [96, 239, 412, 145], label: [424, 239] },
  { tag: '<p>', at: [96, 390, 286, 34], label: [420, 407] },
  { tag: '<a>', at: [96, 440, 206, 62], label: [322, 471] },
  { tag: '<div>', at: [536, 82, 720, 630], label: [900, 688] },
];
const COMPONENTS: Block[] = [
  { tag: '<TopBar />', at: [10, 6, 1260, 54], label: [560, 33] },
  { tag: '<LeftRail />', at: [18, 258, 66, 284], label: [40, 570] },
  { tag: '<Hero />', at: [92, 192, 432, 364], label: [190, 192] },
  { tag: '<StudioStage />', at: [536, 74, 732, 636], label: [820, 676] },
];
const BUTTON: Rect = [104, 447, 189, 48];

const clamp = (value: number) => Math.min(1, Math.max(0, value));
/** How far a beat that starts at `from` seconds has got, eased. */
const beat = (time: number, from: number, length: number) => {
  const t = clamp((time - from) / length);
  return t * t * (3 - 2 * t);
};

/** How long each view takes to finish drawing, in seconds. After that nothing is redrawn. */
const LENGTH: Record<ScreenView, number> = {
  page: 2.1, structure: 1, style: 0.9, press: 1.9, types: 0.9, components: 1, project: 0.5, files: 0.9, classes: 0.9,
};
/** How long a view takes to come off the page again, in seconds. */
const CLEARING = 0.3;

export function createMonitorScreen(page: CanvasImageSource) {
  const surface = () => {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const texture = new THREE.CanvasTexture(canvas);
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return { context: canvas.getContext('2d'), texture };
  };
  const base = surface();
  const layer = surface();
  let project: CanvasImageSource | null = null;
  let view: ScreenView = 'page';
  let time = 0;
  /** How long the view has been coming off the page, or null while it stays. */
  let clearing: number | null = null;
  let drawn = false;

  const round = (c: CanvasRenderingContext2D, [x, y, w, h]: Rect, r: number) => {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
  };
  const tag = (c: CanvasRenderingContext2D, text: string, x: number, y: number, size = 27) => {
    c.font = `500 ${size}px ${MONO}`;
    c.textBaseline = 'middle';
    const width = c.measureText(text).width + size;
    c.fillStyle = BLUE;
    round(c, [x, y - size * 0.86, width, size * 1.72], size * 0.42);
    c.fill();
    c.fillStyle = '#ffffff';
    c.fillText(text, x + size / 2, y + 1);
  };
  const outline = (c: CanvasRenderingContext2D, at: Rect, fill: string | null, width = 3.5) => {
    round(c, at, 12);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    c.strokeStyle = BLUE;
    c.lineWidth = width;
    c.stroke();
  };
  /** A sheet that lies on the lifted layer, with its shadow left behind on the page. */
  const sheet = (under: CanvasRenderingContext2D, over: CanvasRenderingContext2D, at: Rect, fill: string, shown: number) => {
    const [x, y, w, h] = at;
    under.save();
    under.globalAlpha = shown;
    under.shadowColor = 'rgba(40, 28, 14, .34)';
    under.shadowBlur = 54;
    under.shadowOffsetX = 10;
    under.shadowOffsetY = 26;
    under.fillStyle = 'rgba(70, 52, 32, .5)';
    round(under, [x + 14, y + 16, w - 22, h - 22], 24);
    under.fill();
    under.restore();
    over.fillStyle = fill;
    round(over, at, 24);
    over.fill();
  };

  /** The page, paled a little so that what is marked on it stands out. */
  const paled = (c: CanvasRenderingContext2D) => {
    c.drawImage(page, 0, 0, WIDTH, HEIGHT);
    c.fillStyle = 'rgba(250, 248, 243, .35)';
    c.fillRect(0, 0, WIDTH, HEIGHT);
  };

  /** Structure first, then each block takes its styling, and the page is whole. */
  const build = (c: CanvasRenderingContext2D) => {
    c.fillStyle = PAPER;
    c.fillRect(0, 0, WIDTH, HEIGHT);
    BLOCKS.forEach(({ at, outer }, i) => {
      const styled = outer ? 0 : beat(time, 0.7 + i * 0.09, 0.4);
      if (styled > 0) {
        c.save();
        c.globalAlpha = styled;
        round(c, at, 12);
        c.clip();
        c.drawImage(page, 0, 0, WIDTH, HEIGHT);
        c.restore();
      }
      const shown = beat(time, i * 0.07, 0.3) * (1 - beat(time, 1.5, 0.4));
      if (shown <= 0) return;
      c.save();
      c.globalAlpha = shown;
      outline(c, at, styled > 0 || outer ? null : WASH);
      c.restore();
    });
    const whole = beat(time, 1.45, 0.6);
    if (whole > 0) {
      c.globalAlpha = whole;
      c.drawImage(page, 0, 0, WIDTH, HEIGHT);
      c.globalAlpha = 1;
    }
  };

  const lines = (c: CanvasRenderingContext2D, x: number, y: number, step: number, size: number, rows: readonly (readonly [string, string][])[]) => {
    c.textBaseline = 'middle';
    c.font = `500 ${size}px ${MONO}`;
    rows.forEach((row, i) => {
      const shown = beat(time, 0.18 + i * 0.07, 0.3);
      if (!shown) return;
      c.globalAlpha = shown;
      let at = x;
      for (const [text, color] of row) {
        c.fillStyle = color;
        c.fillText(text, at, y + i * step);
        at += c.measureText(text).width;
      }
    });
    c.globalAlpha = 1;
  };

  const paint: Record<ScreenView, (under: CanvasRenderingContext2D, over: CanvasRenderingContext2D) => void> = {
    page: (under) => build(under),
    structure: (under, over) => {
      paled(under);
      BLOCKS.forEach(({ tag: name, at, label, outer }, i) => {
        under.globalAlpha = over.globalAlpha = beat(time, i * 0.07, 0.35);
        outline(under, at, outer ? null : TINT, 4);
        tag(over, name, label[0], label[1], 29);
      });
    },
    style: (under, over) => {
      under.drawImage(page, 0, 0, WIDTH, HEIGHT);
      const shown = beat(time, 0, 0.4);
      over.globalAlpha = shown;
      const at: Rect = [600, 118, 590, 540];
      sheet(under, over, at, '#ffffff', shown);
      over.textBaseline = 'alphabetic';
      ([[`600 108px ${DISPLAY}`, 'Fredoka', BLUE], [`400 108px ${SANS}`, 'Nunito', INK], [`500 100px ${MONO}`, 'DM Mono', INK]] as const).forEach(([font, name, color], i) => {
        over.fillStyle = color;
        over.font = font;
        over.fillText('Aa', 646 + i * 182, 268);
        over.fillStyle = QUIET;
        over.font = `600 28px ${SANS}`;
        over.fillText(name, 650 + i * 182, 332);
      });
      over.fillStyle = '#e4ddd2';
      over.fillRect(646, 376, 498, 3);
      ([[PAPER, 'bg'], [INK, 'ink'], [BLUE, 'accent']] as const).forEach(([color, name], i) => {
        const pop = beat(time, 0.25 + i * 0.1, 0.35);
        over.globalAlpha = shown * pop;
        over.fillStyle = color;
        over.beginPath();
        over.arc(712 + i * 168, 474, 54 * (0.7 + 0.3 * pop), 0, Math.PI * 2);
        over.fill();
        over.strokeStyle = '#ddd5c8';
        over.lineWidth = i ? 0.01 : 3;
        over.stroke();
        over.fillStyle = QUIET;
        over.textAlign = 'center';
        over.fillText(name, 712 + i * 168, 588);
        over.textAlign = 'left';
      });
    },
    press: (under, over) => {
      under.drawImage(page, 0, 0, WIDTH, HEIGHT);
      const glide = beat(time, 0.1, 0.75);
      const down = beat(time, 0.95, 0.12) * (1 - beat(time, 1.12, 0.22));
      const answered = beat(time, 1.0, 0.3);
      const [x, y, w, h] = BUTTON;
      if (answered > 0) {
        // The page's own button, turning blue under the press.
        const grow = 1 + 0.12 * answered - 0.08 * down;
        const [bw, bh] = [w * grow, h * grow];
        under.save();
        under.globalAlpha = answered;
        under.translate(x + w / 2, y + h / 2);
        under.fillStyle = BLUE;
        round(under, [-bw / 2, -bh / 2, bw, bh], bh / 2);
        under.fill();
        under.fillStyle = '#ffffff';
        under.font = `600 ${15.5 * grow}px ${SANS}`;
        under.textAlign = 'center';
        under.textBaseline = 'middle';
        under.fillText('Explore my work  ↗', 0, 1);
        under.restore();
        const ring = beat(time, 1.0, 0.8);
        under.save();
        under.globalAlpha = (1 - ring) * 0.8;
        under.strokeStyle = BLUE;
        under.lineWidth = 6;
        round(under, [x - 44 * ring, y - 44 * ring, w + 88 * ring, h + 88 * ring], (h + 88 * ring) / 2);
        under.stroke();
        under.restore();
      }
      over.save();
      // A little to the right, because the lifted layer is seen from the side.
      over.translate(560 + (282 - 560) * glide, 650 + (476 - 650) * glide);
      over.scale(3.1 - 0.35 * down, 3.1 - 0.35 * down);
      over.beginPath();
      [[0, 0], [0, 21], [5.4, 16.2], [9.2, 24.6], [12.8, 23], [9, 14.8], [16.2, 14.2]].forEach(([px, py], i) => (i ? over.lineTo(px, py) : over.moveTo(px, py)));
      over.closePath();
      over.fillStyle = INK;
      over.strokeStyle = '#ffffff';
      over.lineWidth = 2.4;
      over.lineJoin = 'round';
      over.stroke();
      over.fill();
      over.restore();
    },
    types: (under, over) => {
      under.drawImage(page, 0, 0, WIDTH, HEIGHT);
      const shown = beat(time, 0, 0.4);
      over.globalAlpha = shown;
      sheet(under, over, [300, 150, 800, 500], CODE, shown);
      const [key, name, type, plain] = ['#c79bb0', '#d9a679', '#8fb1d6', '#c9d6e2'];
      // toolkit.data.ts, as it is.
      lines(over, 356, 226, 70, 43, [
        [['interface ', key], ['Tool ', name], ['{', plain]],
        [['  name', plain], [': ', key], ['string', type], [';', plain]],
        [['  about', plain], [': ', key], ['string', type], [';', plain]],
        [['  callout', plain], [': ', key], ['string', type], [';', plain]],
        [['  projects', plain], [': ', key], ['ProjectLink', type], ['[];', plain]],
        [['}', plain]],
      ]);
    },
    components: (under, over) => {
      paled(under);
      COMPONENTS.forEach(({ tag: name, at, label }, i) => {
        // The outlines stay on what they mark, and only the names lift off the page.
        under.globalAlpha = over.globalAlpha = beat(time, i * 0.13, 0.35);
        outline(under, at, null, 5);
        tag(over, name, label[0], label[1], 28);
      });
    },
    project: (under) => {
      const shown = beat(time, 0, 0.45);
      under.drawImage(page, 0, 0, WIDTH, HEIGHT);
      if (!project) return;
      under.globalAlpha = shown;
      under.drawImage(project, 0, 0, WIDTH, HEIGHT);
    },
    files: (under, over) => {
      under.drawImage(page, 0, 0, WIDTH, HEIGHT);
      const shown = beat(time, 0, 0.4);
      over.globalAlpha = shown;
      sheet(under, over, [560, 128, 600, 540], '#ffffff', shown);
      // The site's own routes, and how it is built.
      lines(over, 612, 206, 74, 42, [
        [['src/app/', BLUE]],
        [['  layout.jsx', INK]],
        [['  page.jsx', INK]],
        [['  globals.css', INK]],
        [['next.config.js', BLUE]],
        [["  output: 'export'", QUIET]],
      ]);
    },
    classes: (under, over) => {
      under.drawImage(page, 0, 0, WIDTH, HEIGHT);
      const shown = beat(time, 0, 0.4);
      over.globalAlpha = shown;
      sheet(under, over, [470, 128, 720, 540], '#ffffff', shown);
      over.textBaseline = 'alphabetic';
      over.fillStyle = INK;
      over.font = `600 76px ${DISPLAY}`;
      over.fillText('The things I', 524, 238);
      over.fillStyle = BLUE;
            over.fillText('build with.', 524, 326);
      ['font-display', 'font-semibold', 'text-ink', 'leading-[1.08]', 'tracking-[-0.015em]'].reduce(
        ([x, y], name, i) => {
          over.font = `500 32px ${MONO}`;
          const width = over.measureText(name).width + 40;
          const wraps = x + width > 1150;
          const [left, top] = wraps ? [524, y + 78] : [x, y];
          over.globalAlpha = shown * beat(time, 0.2 + i * 0.09, 0.3);
          over.fillStyle = WASH;
          round(over, [left, top, width, 60], 30);
          over.fill();
          over.fillStyle = BLUE;
          over.textBaseline = 'middle';
          over.fillText(name, left + 20, top + 31);
          return [left + width + 16, top];
        },
        [524, 386],
      );
    },
  };

  const draw = () => {
    const [under, over] = [base.context, layer.context];
    if (!under || !over) return;
    for (const context of [under, over]) {
      context.globalAlpha = 1;
      context.clearRect(0, 0, WIDTH, HEIGHT);
    }
    paint[view](under, over);
    if (clearing !== null) {
      // The page itself never goes: it comes back through what was marked on it.
      const gone = beat(clearing, 0, CLEARING);
      under.globalAlpha = over.globalAlpha = gone;
      under.drawImage(page, 0, 0, WIDTH, HEIGHT);
      over.globalCompositeOperation = 'destination-out';
      over.fillStyle = INK;
      over.fillRect(0, 0, WIDTH, HEIGHT);
      over.globalCompositeOperation = 'source-over';
    }
    base.texture.needsUpdate = true;
    layer.texture.needsUpdate = true;
  };

  return {
    base: base.texture,
    layer: layer.texture,
    /** Starts a view from its beginning, or at its end when nothing should move. */
    show(next: ScreenView, still = false) {
      view = next;
      time = still ? LENGTH[next] : 0;
      clearing = null;
      drawn = false;
    },
    /** Takes the view off again, and leaves the whole page as it was. */
    clear() {
      clearing = 0;
      drawn = false;
    },
    /** What is on the screen, which is still the old view while that is being cleared. */
    get view() {
      return view;
    },
    /** The picture behind the Angular view. It arrives later, so the view is drawn again. */
    set project(image: CanvasImageSource) {
      project = image;
      if (view === 'project') drawn = false;
    },
    advance(seconds: number) {
      if (drawn) return;
      if (clearing !== null) {
        clearing = Math.min(CLEARING, clearing + seconds);
        draw();
        if (clearing < CLEARING) return;
        view = 'page';
        time = LENGTH.page;
        clearing = null;
        drawn = true;
        return;
      }
      time = Math.min(LENGTH[view], time + seconds);
      draw();
      drawn = time >= LENGTH[view];
    },
    dispose() {
      base.texture.dispose();
      layer.texture.dispose();
    },
  };
}

export type MonitorScreen = ReturnType<typeof createMonitorScreen>;
