import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained HTML file (the artifact host allows no other origins for scripts).
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  server: { fs: { allow: ['..'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 5000, reportCompressedSize: false },
});
