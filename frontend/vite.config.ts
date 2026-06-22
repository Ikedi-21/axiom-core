// frontend/vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import tailwindcss from '@tailwindcss/vite'; // 🟢 Import Tailwind Engine

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(), // 🟢 Activate Tailwind compilation
    nodePolyfills({
      include: ['crypto', 'buffer', 'stream', 'util', 'events'],
    }),
  ],
});