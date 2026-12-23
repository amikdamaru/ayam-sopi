import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Generates dist/sw.js after the build. The precache list is every file of the build
 * (HTML, JS, CSS, fonts, tiles, chickens, Stage Clear, dictionary, BGM, manifest, icons),
 * and the cache version is a hash of their contents: every deploy gets a fresh cache and
 * old caches are deleted, so stale versions are not kept around.
 */
function serviceWorkerPlugin() {
  let outDir = 'dist';
  return {
    name: 'ayam-sopi-sw',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; },
    closeBundle() {
      const files = [];
      const walk = (dir) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const p = path.join(dir, e.name);
          if (e.isDirectory()) walk(p);
          else files.push(p);
        }
      };
      walk(outDir);
      const hash = crypto.createHash('sha256');
      const urls = [];
      for (const f of files.sort()) {
        const rel = path.relative(outDir, f).split(path.sep).join('/');
        if (rel === 'sw.js' || rel.split('/').some((p) => p.startsWith('.'))) continue; // dotfiles (.htaccess) are not served
        hash.update(rel);
        hash.update(fs.readFileSync(f));
        urls.push(`./${rel}`);
      }
      urls.unshift('./');
      const version = hash.digest('hex').slice(0, 12);
      const tpl = fs.readFileSync('scripts/sw-template.js', 'utf8');
      const sw = tpl.replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(urls, null, 2));
      fs.writeFileSync(path.join(outDir, 'sw.js'), sw);
      console.log(`\n[sw] version ${version}, ${urls.length} files precached`);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), serviceWorkerPlugin()],
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
});
