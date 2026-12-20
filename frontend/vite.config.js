import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const backendDirectory = fileURLToPath(new URL('../backend/', import.meta.url));
  const { PORT = '5000' } = loadEnv(mode, backendDirectory, 'PORT');
  const apiTarget = `http://127.0.0.1:${PORT}`;

  return {
    server: {
      proxy: { '/health': apiTarget, '/api/': apiTarget },
    },
  };
});
