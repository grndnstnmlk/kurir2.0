import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vite.dev/config/
export default defineConfig({
  base: '/kurir2.0/', // Mendukung hosting GitHub Pages di https://grndnstnmlk.github.io/kurir2.0/
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 40,
            },
            {
              name: 'vendor-supabase',
              test: /node_modules[\\/]@supabase[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-leaflet',
              test: /node_modules[\\/]leaflet[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-tesseract',
              test: /node_modules[\\/]tesseract\.js[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-zxing',
              test: /node_modules[\\/]@zxing[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-jsqr',
              test: /node_modules[\\/]jsqr[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-icons',
              test: /node_modules[\\/]lucide-react[\\/]/,
              priority: 20,
            },
          ],
        },
      },
    },
  },
  server: {
    host: true,
    port: 5173,
  },
});
