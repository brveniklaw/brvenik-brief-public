// Builds the static parts of the Brief: shared assets and the newsroom screens.
// Pages themselves are drawn by api/page.mjs from the newsroom's data.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dist');
await fs.rm(OUT, { recursive: true, force: true });
await fs.cp(path.join(ROOT, 'site/assets'), path.join(OUT, 'assets'), { recursive: true });
// The live-preview shell (used before stories are copied in) needs these in the browser.
for (const f of ['render.mjs', 'config.json', 'icons.json']) await fs.copyFile(path.join(ROOT, 'site', f), path.join(OUT, 'assets', f));
await fs.cp(path.join(ROOT, 'site/newsroom'), path.join(OUT, 'newsroom'), { recursive: true });
await fs.writeFile(path.join(OUT, 'build-report.json'), JSON.stringify({ built_at: new Date().toISOString(), mode: 'newsroom' }, null, 2));
console.log('Built assets and newsroom.');
