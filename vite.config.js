import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Fontes do Excalidraw junto com o programa, para o Draw funcionar sem internet.
 * A Xiaolai (chinês, 12 MB) fica de fora.
 */
function drawFonts() {
  const source = path.resolve('node_modules/@excalidraw/excalidraw/dist/prod/fonts');
  let outDir;
  return {
    name: 'gedition-draw-fonts',
    configResolved(config) { outDir = path.resolve(config.root, config.build.outDir); },
    configureServer(server) {
      server.middlewares.use('/excalidraw/fonts', (req, res, next) => {
        const file = path.join(source, decodeURIComponent(req.url.split('?')[0]));
        if (!file.startsWith(source) || !fs.existsSync(file)) return next();
        res.setHeader('Content-Type', 'font/woff2');
        return fs.createReadStream(file).pipe(res);
      });
    },
    closeBundle() {
      fs.cpSync(source, path.join(outDir, 'excalidraw/fonts'), {
        recursive: true,
        filter: (from) => path.basename(from) !== 'Xiaolai',
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), drawFonts()],
  base: './',
  // Já vem pronto num arquivo só; reempacotar em desenvolvimento quebra o caminho do .wasm
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  server: { port: 5173, open: true },
});