// Build step for Cloudflare Pages: copy ONLY the deployable site into dist/.
// Usage: npm run build   (then: npx wrangler pages deploy dist --project-name crusthylia)
// The functions/ directory stays at the project root; wrangler picks it up from there.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

// Explicit allow-list. Anything not listed here is never deployed
// (tests/, node_modules/, docs/, playwright files, package files, .omc/, .git/...).
const DIRS = ['assets', 'blog'];
const FILES = ['favicon.svg', 'robots.txt', 'sitemap.xml', '_redirects', '_headers'];

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);

let copied = 0;
const copy = (rel) => {
  const src = join(root, rel);
  if (!existsSync(src)) {
    console.warn(`  skip (missing): ${rel}`);
    return;
  }
  cpSync(src, join(dist, rel), { recursive: true });
  copied += statSync(src).isDirectory() ? countFiles(src) : 1;
};
const countFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).reduce(
    (n, e) => n + (e.isDirectory() ? countFiles(join(dir, e.name)) : 1), 0);

for (const f of readdirSync(root).filter((f) => f.endsWith('.html')).sort()) copy(f);
for (const d of DIRS) copy(d);
for (const f of FILES) copy(f);

console.log(`build: ${copied} files -> ${dist}`);
