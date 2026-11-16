import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // HTTP by default. Set VITE_HTTPS=true to serve over self-signed HTTPS, which phones
    // need for GPS/camera when opening the app via a LAN IP (http://localhost works without it).
    ...(process.env.VITE_HTTPS === 'true' ? [basicSsl()] : []),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@mirage/shared': path.resolve(__dirname, '../shared/src/index.ts'),
    },
  },
  server: {
    // Allow HTTPS tunnels to the dev server for phone testing (camera/AR need HTTPS)
    allowedHosts: ['zipping-emporium-evoke.ngrok-free.dev', 'zipping-emporium-evoke.ngrok-free.app', 'zipping-emporium-evoke.ngrok.app', 'zipping-emporium-evoke.trycloudflare.com'],
    host: true, // Listen on all network addresses (0.0.0.0)
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://localhost:4000',
        ws: true,
      },
    },
  },
});

