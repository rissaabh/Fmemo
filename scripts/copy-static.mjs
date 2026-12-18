import fs from 'node:fs';
import path from 'node:path';

const files = [
  ['src/overlay/overlay.html', 'dist/overlay/overlay.html'],
  ['src/overlay/overlay.css', 'dist/overlay/overlay.css'],
  ['src/editor/editor.html', 'dist/editor/editor.html'],
  ['src/editor/editor.css', 'dist/editor/editor.css'],
];

for (const [src, dest] of files) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}
