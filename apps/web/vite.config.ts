import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/* Two pages: index.html (the HerdLink app: static HTML/CSS shell + legacy screens + TS/React islands) and login.html (React).
   The original screen code (public/legacy) and module pages (public/mod) are copied as they are. */
export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2022',
    rollupOptions: { input: { index: 'index.html', login: 'login.html' } },
  },
  server: { proxy: { '/api': { target: 'http://localhost:8787', ws: true } } },
});
