import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const distDir = path.join(projectRoot, 'dist');
const publicManifestPath = path.join(projectRoot, 'public', 'assets', 'manifest.json');
const distAssetsDir = path.join(distDir, 'assets');
const distManifestPath = path.join(distAssetsDir, 'manifest.json');
const releaseDir = path.join(projectRoot, 'release');
const zipPath = path.join(releaseDir, 'qilou-cheungfun.zip');

const DIST_INDEX_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <title>骑楼拉肠档</title>
  <link rel="stylesheet" href="./style.css" />
</head>
<body>
  <div id="stage-root">
    <div id="app-shell">
      <div class="shell-awning"></div>
      <div class="shell-card">
        <div class="shell-badge">广州老字号</div>
        <h1 class="shell-title">骑楼拉肠档</h1>
        <p class="shell-subtitle">蒸一屉热辣辣的滑嫩拉肠</p>
        <p class="shell-status">正在开档热锅…</p>
      </div>
    </div>
    <canvas id="game-canvas" aria-label="骑楼拉肠档游戏画布"></canvas>
  </div>
  <script defer src="./app.js"></script>
</body>
</html>
`;

function removeForbiddenFiles(dir) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      removeForbiddenFiles(fullPath);
      continue;
    }
    if (entry.name === '.DS_Store' || entry.name.endsWith('.map')) {
      fs.unlinkSync(fullPath);
      console.log(`[minitool] Removed ${path.relative(projectRoot, fullPath)}`);
    }
  }
}

function ensureCssBundle() {
  const targetCss = path.join(distDir, 'style.css');
  if (fs.existsSync(targetCss)) return;

  const entries = fs.readdirSync(distDir);
  const cssFile = entries.find((name) => name.endsWith('.css'));
  if (cssFile) {
    fs.renameSync(path.join(distDir, cssFile), targetCss);
    console.log(`[minitool] Normalized CSS filename: ${cssFile} -> style.css`);
    return;
  }

  const assetsEntries = fs.existsSync(distAssetsDir) ? fs.readdirSync(distAssetsDir) : [];
  const assetCssFile = assetsEntries.find((name) => name.endsWith('.css'));
  if (assetCssFile) {
    fs.renameSync(path.join(distAssetsDir, assetCssFile), targetCss);
    console.log(`[minitool] Moved CSS bundle: assets/${assetCssFile} -> style.css`);
    return;
  }

  throw new Error('Missing compiled CSS output (expected dist/style.css).');
}

function assertOutputExists() {
  const appJs = path.join(distDir, 'app.js');
  const styleCss = path.join(distDir, 'style.css');

  if (!fs.existsSync(appJs)) {
    throw new Error('Missing compiled JS output (expected dist/app.js).');
  }
  if (!fs.existsSync(styleCss)) {
    throw new Error('Missing compiled CSS output (expected dist/style.css).');
  }
}

function main() {
  if (!fs.existsSync(distDir)) {
    throw new Error(`dist directory not found: ${distDir}. Run vite build first.`);
  }

  ensureCssBundle();
  assertOutputExists();

  if (!fs.existsSync(distManifestPath)) {
    fs.mkdirSync(distAssetsDir, { recursive: true });
    if (fs.existsSync(publicManifestPath)) {
      fs.copyFileSync(publicManifestPath, distManifestPath);
      console.log('[minitool] Copied public/assets/manifest.json -> dist/assets/manifest.json');
    } else {
      fs.writeFileSync(
        distManifestPath,
        JSON.stringify({ version: 1, name: 'qilou-cheungfun', images: {}, audio: {} }, null, 2) + '\n',
        'utf8'
      );
      console.log('[minitool] Generated dist/assets/manifest.json');
    }
  }

  const distIndexPath = path.join(distDir, 'index.html');
  fs.writeFileSync(distIndexPath, DIST_INDEX_HTML, 'utf8');
  console.log('[minitool] Wrote clean static-first-screen dist/index.html');

  removeForbiddenFiles(distDir);

  fs.mkdirSync(releaseDir, { recursive: true });
  if (fs.existsSync(zipPath)) {
    fs.unlinkSync(zipPath);
  }

  execFileSync('zip', ['-r', zipPath, '.', '-x', '*.DS_Store'], {
    cwd: distDir,
    stdio: 'inherit',
  });

  const stat = fs.statSync(zipPath);
  console.log(`[minitool] Built ${path.relative(projectRoot, zipPath)} (${stat.size} bytes)`);
}

main();
