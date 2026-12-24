/**
 * Draws the site's own technology logos into one picture per category, for the Blender
 * build to put on the 3D objects. Only needed again when toolIcons.jsx or data.js change:
 *
 *   node tools/blender/toolkit/draw_logos.mjs
 *
 * It uses the installed Google Chrome. Set CHROME to use another one.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CELL = 192;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = path.join(ROOT, 'assets/toolkit/textures');
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const require = createRequire(path.join(ROOT, 'package.json'));
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

/** Runs one of the site's modules as it is, so nothing here repeats its contents. */
function load(file) {
  const source = readFileSync(path.join(ROOT, file), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', 'React', outputText)(require, module, module.exports, React);
  return module.exports;
}

const { PORTFOLIO } = load('src/data.js');
const { TOOL_ICONS } = load('src/components/toolkit/toolIcons.jsx');
const publicUrl = pathToFileURL(path.join(ROOT, 'public')).href;

mkdirSync(OUT, { recursive: true });
const scratch = mkdtempSync(path.join(tmpdir(), 'toolkit-logos-'));
const sheets = {};
for (const { id } of PORTFOLIO.categories.filter((category) => category.id !== 'all')) {
  const names = PORTFOLIO.skills.filter((skill) => skill.cat === id).map((skill) => skill.name);
  const missing = names.filter((name) => !TOOL_ICONS[name]);
  if (missing.length) throw new Error(`No logo for ${missing.join(', ')}`);
  const columns = Math.ceil(Math.sqrt(names.length));
  const rows = Math.ceil(names.length / columns);
  const cells = names.map((name) => `<i>${renderToStaticMarkup(TOOL_ICONS[name]).replaceAll('src="/', `src="${publicUrl}/`)}</i>`);
  // The objects stay cream in every theme, so logos in the text colour are always dark.
  const html = `<!doctype html><style>
    :root { --c-ink: #2b2620 }
    body { margin: 0; display: grid; grid-template-columns: repeat(${columns}, ${CELL}px) }
    i { width: ${CELL}px; height: ${CELL}px; padding: 14px; box-sizing: border-box; display: block }
    i > * { width: 100%; height: 100%; display: block }
  </style>${cells.join('')}`;
  const page = path.join(scratch, `${id}.html`);
  writeFileSync(page, html);
  execFileSync(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--default-background-color=00000000',
    `--user-data-dir=${path.join(scratch, 'profile')}`, `--window-size=${columns * CELL},${rows * CELL}`,
    `--screenshot=${path.join(OUT, `logos-${id}.png`)}`, pathToFileURL(page).href,
  ], { stdio: 'ignore' });
  sheets[id] = { columns, rows, names };
}
rmSync(scratch, { recursive: true, force: true });
writeFileSync(path.join(OUT, 'logos.json'), `${JSON.stringify(sheets, null, 2)}\n`);
console.log(Object.entries(sheets).map(([id, sheet]) => `${id}: ${sheet.names.length}`).join(', '));
