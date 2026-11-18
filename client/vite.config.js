import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const clientDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(clientDir, '..');

export default defineConfig(({ mode }) => {
  const fromRoot = loadEnv(mode, repoRoot, 'VITE_');
  const fromClient = loadEnv(mode, clientDir, 'VITE_');
  const merged = { ...fromRoot, ...fromClient };
  const define = {};
  for (const [key, value] of Object.entries(merged)) {
    define[`import.meta.env.${key}`] = JSON.stringify(value);
  }

  return {
    define,
    envDir: clientDir,
    plugins: [react()],
    server: {
      host: '0.0.0.0',
      port: 3000,
      // Si 3000 está ocupado (p. ej. otra instancia de Vite), usa 3001, 3002…
      strictPort: false,
      proxy: {
        '/api': 'http://localhost:4000',
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: './src/test/setup.js',
      globals: true,
      reporters: ['default', 'json', 'junit'],
      outputFile: {
        json: './reports/results.json',
        junit: './reports/junit.xml'
      }
    },
  };
});
