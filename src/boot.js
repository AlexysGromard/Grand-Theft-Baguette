// Premier fichier chargé : affiche l'écran de chargement, puis va chercher le jeu.
import '@fontsource/anton/400.css'; // police hébergée avec le jeu (pas d'appel à Google Fonts)
import './style.css';
import { endLoader, failLoader, startLoader } from './ui/loader.js';

startLoader();
try {
  const { start } = await import('./main.js');
  await start();
  endLoader();
} catch (err) {
  failLoader(err);
}
