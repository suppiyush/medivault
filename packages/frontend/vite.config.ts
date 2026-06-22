import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/auth': 'http://localhost:3001',
      '/records': 'http://localhost:3001',
      '/profiles': 'http://localhost:3001',
      '/family': 'http://localhost:3001',
      '/emergency': 'http://localhost:3001',
    },
  },
});
