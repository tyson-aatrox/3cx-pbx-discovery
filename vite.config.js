import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';

export default defineConfig({
  plugins:[react()],
  publicDir:false,
  build:{
    cssCodeSplit:false,
    emptyOutDir:false,
    outDir:'public',
    rollupOptions:{
      input:resolve(process.cwd(),'src/main.jsx'),
      output:{
        entryFileNames:'assets/discovery-react.js',
        chunkFileNames:'assets/[name]-[hash].js',
        assetFileNames:asset=>asset.name?.endsWith('.css')?'assets/discovery-react.css':'assets/[name]-[hash][extname]'
      }
    }
  }
});
