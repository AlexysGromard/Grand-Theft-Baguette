// Clavier, souris et bouton de démarrage.
import { MG, initAudio } from './audio/audio.js';
import { cv } from './core/canvas.js';
import { K, S, cam, mouse, player } from './core/state.js';
import { WEAP, cycleWeapon, honkPlayer, interact, selectWeapon } from './entities/player.js';
import { toast } from './game/objectives.js';
import { buy, closeShop } from './ui/shop.js';

/* ================= ENTRÉES ================= */
addEventListener('keydown',e=>{
 if(S.shop){if(/^Digit[1-9]$/.test(e.code))buy(+e.code.slice(5)-1);if(e.code==='Escape'||e.code==='KeyE')closeShop();e.preventDefault();return;}
 K[e.code]=true;const k=e.key.toLowerCase();
 if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Tab'].includes(e.code))e.preventDefault();
 if(e.repeat)return;
 if(e.code==='KeyE')interact();
 if(/^Digit[1-4]$/.test(e.code))selectWeapon(WEAP[+e.code.slice(5)-1]);
 if(e.code==='KeyF'||e.code==='Tab')cycleWeapon(1);
 if(e.code==='KeyC'&&S.running){S.camMode=S.camMode?0:1;toast(S.camMode?'🎥 Caméra poursuite (en voiture)':'🎥 Caméra du dessus');}
 if(e.code==='KeyH'&&player.car&&S.running)honkPlayer();
 if((e.code==='KeyP'||e.code==='Escape')&&S.running&&!S.over)S.paused=!S.paused;
 if(k==='m'&&MG){S.muted=!S.muted;MG.gain.value=S.muted?0:.5;toast(S.muted?'🔇 Son coupé':'🔊 Son activé');}
});
addEventListener('keyup',e=>{K[e.code]=false;});
addEventListener('blur',()=>{for(const k in K)K[k]=false;mouse.down=false;});
cv.addEventListener('mousemove',e=>{mouse.x=e.clientX;mouse.y=e.clientY;});
cv.addEventListener('mousedown',e=>{if(e.button===0)mouse.down=true;mouse.x=e.clientX;mouse.y=e.clientY;});
addEventListener('mouseup',()=>{mouse.down=false;});
cv.addEventListener('contextmenu',e=>e.preventDefault());
cv.addEventListener('wheel',e=>{e.preventDefault();if(S.running)cycleWeapon(e.deltaY>0?1:-1);},{passive:false});
document.getElementById('play').onclick=()=>{initAudio();document.getElementById('start').classList.add('hidden');S.running=true;cam.x=player.x;cam.y=player.y;
 toast('Bienvenue à Paname ! Vole une caisse avec E.');S.zone='';};
if('ontouchstart' in window&&!matchMedia('(pointer:fine)').matches){const t=document.createElement('div');t.id='touch';t.textContent='Ce jeu se joue au clavier + souris 🖥️';document.body.appendChild(t);}
