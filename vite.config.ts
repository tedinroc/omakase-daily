import { defineConfig } from 'vite';
import { devvit } from '@devvit/start/vite';

export default defineConfig({
  plugins: [
    devvit({
      client: {
        build: {
          sourcemap: false,
          chunkSizeWarningLimit: 1000,
        },
      },
      server: {
        resolve: {
          dedupe: ['@devvit/server'],
        },
      },
    }),
  ],
});
