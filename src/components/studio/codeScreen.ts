import * as THREE from 'three';

const WIDTH = 768;
const HEIGHT = 480;
const LINE = 22;
const TOP = 55;
const LEFT = 160;
const VISIBLE = 18;
const COLORS = ['#d9a679', '#8fb1d6', '#a9c39a', '#c9d6e2', '#c79bb0'];
const INDENTS = [0, 1, 1, 2, 2, 1, 0];

interface Token {
  width: number;
  color: string;
}
interface Line {
  indent: number;
  tokens: Token[];
}

/** A repeatable stream of made-up numbers, so the screen looks the same on every visit. */
function numbers(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** The code editor on the right monitor. It adds a word whenever `type` is called. */
export function createCodeScreen() {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const random = numbers(11);
  let count = 0;
  const newLine = (): Line => {
    const indent = INDENTS[count++ % INDENTS.length];
    const tokens: Token[] = [];
    let used = 0;
    const words = 1 + Math.floor(random() * 4);
    for (let i = 0; i < words; i++) {
      const width = 30 + random() * 98;
      used += width + 10;
      if (LEFT + indent * 26 + used > WIDTH - 40) break;
      tokens.push({ width, color: COLORS[Math.floor(random() * COLORS.length)] });
    }
    return { indent, tokens };
  };
  const lines = Array.from({ length: VISIBLE - 2 }, newLine);
  let next = newLine();
  let typed = 0;
  let caret = true;

  const bar = (x: number, y: number, width: number, height: number, color: string) => {
    if (!context) return;
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(x, y, width, height, height / 2);
    context.fill();
  };

  const draw = () => {
    if (!context) return;
    context.fillStyle = '#23262f';
    context.fillRect(0, 0, WIDTH, HEIGHT);
    context.fillStyle = '#1d2028';
    context.fillRect(0, 0, 112, HEIGHT);
    context.fillRect(112, 0, WIDTH - 112, 33);
    context.fillStyle = '#23262f';
    context.fillRect(112, 0, 132, 33);
    bar(132, 13, 82, 8, '#c9d6e2');
    for (let k = 0; k < 9; k++) bar(20 + (k % 3 > 0 ? 12 : 0), TOP + k * 26, 45 + ((k * 37) % 44) * 0.75, 7, '#5b6473');
    const current: Line = { indent: next.indent, tokens: next.tokens.slice(0, typed) };
    [...lines, current].forEach((line, row) => {
      const y = TOP + row * LINE;
      bar(128, y + 1, 12, 6, '#454c5a');
      let x = LEFT + line.indent * 26;
      for (const token of line.tokens) {
        bar(x, y, token.width, 8.5, token.color);
        x += token.width + 10;
      }
      if (row === lines.length && caret) {
        context.fillStyle = '#e8eef5';
        context.fillRect(x, y - 4, 2.5, 17);
      }
    });
    texture.needsUpdate = true;
  };

  draw();
  return {
    texture,
    type() {
      caret = true;
      typed += 1;
      if (typed > next.tokens.length) {
        lines.push(next);
        if (lines.length > VISIBLE - 1) lines.shift();
        next = newLine();
        typed = 0;
      }
      draw();
    },
    blink() {
      caret = !caret;
      draw();
    },
    dispose() {
      texture.dispose();
    },
  };
}
