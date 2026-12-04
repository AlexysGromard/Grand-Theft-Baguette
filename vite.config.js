import { defineConfig } from 'vite';

// Politique de sécurité du contenu : le jeu ne charge rien depuis l'extérieur (police et three.js sont
// embarqués), on peut donc tout restreindre à notre propre origine. Les textures sont dessinées dans des
// canvas en mémoire, d'où data:/blob: pour les images.
// frame-ancestors (anti-clickjacking) n'est pas autorisé en <meta> : il faudra l'envoyer en en-tête HTTP
// depuis le serveur (voir « Sécurité » dans le README).
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

/** Injecte la CSP dans index.html au build uniquement (en dev, Vite a besoin de scripts inline pour le HMR). */
function cspMeta() {
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  // Chemins relatifs : le build marche aussi bien à la racine d'un domaine que dans un sous-dossier.
  base: './',
  plugins: [cspMeta()],
  server: {
    // le serveur de jeu (npm run server) écoute sur 2567 ; en ligne, c'est le proxy du VPS qui fait ce relais
    proxy: { '/ws': { target: 'http://127.0.0.1:2567', ws: true, rewrite: (p) => p.replace(/^\/ws/, '') } },
  },
  build: {
    // three.js (~600 Ko) + postprocessing : un peu moins de 800 Ko minifié. C'est attendu.
    chunkSizeWarningLimit: 900,
  },
});
