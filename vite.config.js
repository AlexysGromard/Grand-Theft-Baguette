import { defineConfig } from 'vite';

export default defineConfig({
  // Chemins relatifs : le build marche aussi bien sur GitHub Pages (/Grand-Theft-Baguette/) qu'en local.
  base: './',
  build: {
    // three.js pèse à lui seul ~600 Ko minifié (~160 Ko gzip) : c'est attendu.
    chunkSizeWarningLimit: 800,
  },
});
