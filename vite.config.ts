import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { zipSync } from 'fflate';
import { defineConfig, type Plugin } from 'vite';

const PACKAGE_NAME = 'text-horizon.zip';

/**
 * Makes dist/ double as a Lively project folder, then zips it so it can be
 * imported into Lively as a local wallpaper.
 */
function livelyPackage(): Plugin {
  const source = resolve(import.meta.dirname, 'lively');
  let outDir = '';
  return {
    name: 'lively-package',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    // Lively's CefSharp player opens local wallpapers over file://, where module
    // scripts and crossorigin assets are blocked. Emit a plain deferred script.
    transformIndexHtml: {
      order: 'post',
      handler: (html) =>
        html.replace(/<script type="module" crossorigin/g, '<script defer').replace(/ crossorigin(?=[ >])/g, ''),
    },
    generateBundle() {
      for (const fileName of readdirSync(source)) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(join(source, fileName)) });
      }
    },
    closeBundle() {
      const files: Record<string, Uint8Array> = {};
      for (const entry of readdirSync(outDir, { recursive: true, withFileTypes: true })) {
        if (!entry.isFile() || entry.name === PACKAGE_NAME) continue;
        const path = join(entry.parentPath, entry.name);
        files[relative(outDir, path).replaceAll('\\', '/')] = readFileSync(path);
      }
      writeFileSync(join(outDir, PACKAGE_NAME), zipSync(files, { level: 9 }));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [livelyPackage()],
  build: {
    target: 'es2022',
    modulePreload: false,
    rolldownOptions: { output: { format: 'iife' } },
  },
});
