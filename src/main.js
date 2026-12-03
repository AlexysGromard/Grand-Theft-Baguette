// Point d'entrée : peuple le monde et lance la boucle de jeu.
import './style.css';
import { S } from './core/state.js';
import { respawnWorld, update } from './game/update.js';
import { render } from './render/render.js';
import './input.js';

respawnWorld();
let last=performance.now(),errShown=false;
function frame(now){
 const dt=Math.min(3,(now-last)/16.667);last=now;
 try{if(!S.paused&&!S.shop)update(dt);render();}catch(err){if(!errShown){errShown=true;console.error(err);}}
 requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
