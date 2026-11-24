import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  /* The game is one big component and makes no network calls, so there is
     nothing to code-split and the warning about chunk size is noise. */
  build: { chunkSizeWarningLimit: 1500 },
});
