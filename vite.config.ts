import { defineConfig } from 'vite';

export default defineConfig(({ command }) => {
  const isBuild = command === 'build';

  return {
    base: './',
    define: {
      __MINITOOL_PROD__: isBuild ? 'true' : 'false',
    },
    publicDir: 'public',
    build: isBuild
      ? {
          outDir: 'dist',
          emptyOutDir: true,
          target: ['es2017', 'chrome61'],
          cssTarget: 'chrome61',
          sourcemap: false,
          minify: 'esbuild',
          lib: {
            entry: 'src/main.ts',
            formats: ['iife'],
            name: 'QilouCheungFunApp',
            fileName: () => 'app.js',
            cssFileName: 'style',
          },
          rollupOptions: {
            output: {
              extend: true,
              assetFileNames: (assetInfo) => {
                if (assetInfo.name && assetInfo.name.endsWith('.css')) {
                  return 'style.css';
                }
                return 'assets/[name][extname]';
              },
            },
          },
        }
      : undefined,
  };
});
