import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';

export default defineConfig({
  plugins:[react()],
  build:{
    publicDir:false,
    emptyOutDir:false,
    outDir:'public',
    rollupOptions:{
      input:resolve(process.cwd(),'src/main.jsx'),
      output:{
        entryFileNames:'assets/discovery-react.js',
        chunkFileNames:'assets/[name]-[hash].js',
        assetFileNames:'assets/[name]-[hash][extname]'
      }
    }
  }
});
