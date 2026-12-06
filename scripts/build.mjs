import { rm, mkdir, copyFile } from 'node:fs/promises';

const src = new URL('../src/', import.meta.url);
const out = new URL('../dist/', import.meta.url);

const files = [
  'index.html',
  'base.css',
  'app.css',
  'app.js',
  'attendance-gesture.js',
  'events.js',
  'themes.js',
  'model.js',
  'roster.js',
  'navigation.js',
  'excel.js',
  'manifest.webmanifest',
  'icon.svg',
  'sw.js'
];

await rm(out, { recursive: true, force: true });
await mkdir(new URL('vendor/', out), { recursive: true });

for (const file of files) {
  await copyFile(new URL(file, src), new URL(file, out));
}
await copyFile(
  new URL('../node_modules/exceljs/dist/exceljs.min.js', import.meta.url),
  new URL('vendor/exceljs.min.js', out)
);

console.log('Built dist: HTML, CSS, modules, local Excel library and offline assets.');
