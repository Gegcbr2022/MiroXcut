'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const root = path.resolve(__dirname, '..');
const web = path.join(root, 'dist', 'web');
const target = 'wasm32-unknown-unknown';
const targetDirectory = path.join(root, 'dist', 'preview-engine-target');
execFileSync('cargo', [
  'build', '--locked', '--release',
  '--target', target,
  '--manifest-path', path.join(root, 'preview-engine', 'Cargo.toml'),
  '--target-dir', targetDirectory,
], {cwd: root, stdio: 'inherit'});

const fontsDirectory = path.join(web, 'fonts');
const fontFiles = path.join(fontsDirectory, 'files');
fs.mkdirSync(fontFiles, { recursive: true });

const fonts = [
  ['@fontsource-variable/inter', 'index.css', 'Inter'],
  ['@fontsource-variable/rubik', 'index.css', 'Rubik'],
  ['@fontsource-variable/unbounded', 'index.css', 'Unbounded'],
  ['@fontsource/russo-one', '400.css', 'Russo One'],
];

const fontRules = fonts.map(([packageName, stylesheet, family]) => {
  const folder = path.join(root, 'node_modules', packageName);
  const css = fs.readFileSync(path.join(folder, stylesheet), 'utf8');
  const rules = css.match(/@font-face\s*\{[^}]+\}/g) || [];
  if (!rules.length) throw new Error(`Font CSS is missing for ${family}`);
  for (const rule of rules) {
    for (const match of rule.matchAll(/url\(\.\/files\/([\w.-]+)\)/g)) {
      fs.copyFileSync(path.join(folder, 'files', match[1]), path.join(fontFiles, match[1]));
    }
  }
  fs.copyFileSync(path.join(folder, 'LICENSE'), path.join(fontsDirectory, `${family}-LICENSE.txt`));
  return rules.join('\n').replace(/font-family:\s*'[^']+'/g, `font-family: '${family}'`);
});

fs.writeFileSync(path.join(fontsDirectory, 'fonts.css'), `${fontRules.join('\n\n')}\n`);
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  .replace(/^<link\b[^\n]*https:\/\/fonts\.googleapis\.com[^\n]*\r?\n/gm, '')
  .replace('<link rel="stylesheet" href="styles.css">',
    '<link rel="stylesheet" href="fonts/fonts.css">\n<link rel="stylesheet" href="styles.css">');
fs.writeFileSync(path.join(web, 'index.html'), index);
for (const name of ['styles.css', 'editor.css', 'auto-edits.css', 'icon.png']) {
  fs.copyFileSync(path.join(root, name), path.join(web, name));
}
fs.cpSync(path.join(root, 'js'), path.join(web, 'js'), { recursive: true });

fs.copyFileSync(
  path.join(targetDirectory, target, 'release', 'preview_engine.wasm'),
  path.join(web, 'preview-engine.wasm'),
);
console.log('Editor files, fonts and the Rust preview engine are ready in dist/web.');
