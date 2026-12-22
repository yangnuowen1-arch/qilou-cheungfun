import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const projectRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const entry = path.join(projectRoot, 'tests', 'engine.test.ts');
const outfile = path.join(os.tmpdir(), 'qilou-tests.cjs');

// Reuse Vite's bundled esbuild so we add zero extra devDependencies.
const viteEntry = require.resolve('vite', { paths: [projectRoot] });
const esbuild = require(require.resolve('esbuild', { paths: [path.dirname(viteEntry)] }));

await esbuild.build({
  entryPoints: [entry],
  outfile: outfile,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: ['node18'],
  define: {
    __MINITOOL_PROD__: 'false',
  },
  logLevel: 'silent',
});

try {
  execFileSync(process.execPath, [outfile], { stdio: 'inherit' });
} finally {
  if (fs.existsSync(outfile)) {
    fs.unlinkSync(outfile);
  }
}
