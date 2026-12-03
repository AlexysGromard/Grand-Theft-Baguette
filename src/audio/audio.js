// Sons synthétisés avec la Web Audio API (aucun fichier audio).
import { S, cam, player } from '../core/state.js';
import { hyp } from '../core/utils.js';

/* ================= AUDIO ================= */
let AC=null,MG=null,sirenO,sirenG,engO,engG,NBUF;
function initAudio(){try{AC=new(window.AudioContext||window.webkitAudioContext)();MG=AC.createGain();MG.gain.value=.5;MG.connect(AC.destination);
 NBUF=AC.createBuffer(1,AC.sampleRate,AC.sampleRate);const d=NBUF.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
 sirenO=AC.createOscillator();sirenO.type='square';sirenG=AC.createGain();sirenG.gain.value=0;const f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=1400;sirenO.connect(f);f.connect(sirenG);sirenG.connect(MG);sirenO.start();
 engO=AC.createOscillator();engO.type='sawtooth';engG=AC.createGain();engG.gain.value=0;const f2=AC.createBiquadFilter();f2.type='lowpass';f2.frequency.value=420;engO.connect(f2);f2.connect(engG);engG.connect(MG);engO.start();}catch(e){AC=null;}}
function sfxBeep(f,d,type,v,f2){if(!AC)return;const t=AC.currentTime,o=AC.createOscillator(),g=AC.createGain();o.type=type||'square';o.frequency.setValueAtTime(f,t);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t+d);g.gain.setValueAtTime(v||.12,t);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g);g.connect(MG);o.start(t);o.stop(t+d+.02);}
function sfxNoise(d,v,freq,type){if(!AC)return;const t=AC.currentTime,s=AC.createBufferSource();s.buffer=NBUF;const f=AC.createBiquadFilter();f.type=type||'lowpass';f.frequency.value=freq||2000;const g=AC.createGain();g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+d);s.connect(f);f.connect(g);g.connect(MG);s.start(t);s.stop(t+d+.02);}
const sfxGun=v=>{sfxNoise(.14,.4*v,3200,'highpass');sfxBeep(140,.08,'square',.18*v,50);};
const sfxShotgun=()=>{sfxNoise(.35,.55,1600);sfxBeep(90,.15,'square',.2,40);};
const sfxHit=()=>sfxNoise(.08,.22,700);
const sfxThump=()=>sfxNoise(.12,.35,400);
const sfxCrash=i=>sfxNoise(.25,Math.min(.5,.1+i*.05),900);
const sfxCoin=()=>{sfxBeep(988,.07,'square',.08);setTimeout(()=>sfxBeep(1319,.12,'square',.08),70);};
const sfxFlash=()=>{sfxBeep(2400,.06,'sine',.2);sfxNoise(.12,.25,5000,'highpass');};
const sfxBoom=v=>{sfxNoise(1.1,.75*v,450);sfxBeep(60,.6,'sine',.3*v,30);};
const sfxAlert=()=>{sfxBeep(660,.1,'square',.08);setTimeout(()=>sfxBeep(880,.14,'square',.08),110);};
const sfxScreech=()=>sfxNoise(.12,.05,2500,'bandpass');
function sfxHonk(v){v=v||1;sfxBeep(370,.17,'square',.09*v);sfxBeep(466,.17,'square',.07*v);setTimeout(()=>{sfxBeep(370,.2,'square',.09*v);sfxBeep(466,.2,'square',.07*v);},220);}

function updAudio(){if(!AC)return;const t=AC.currentTime;let sd=1e9;
 if(S.wanted>0)for(const c of S.cars)if(c.cop&&c.siren&&!c.wreck){const d=hyp(c.x-cam.x,c.y-cam.y);if(d<sd)sd=d;}
 sirenG.gain.setTargetAtTime(sd<1000?.06*(1-sd/1000):0,t,.1);sirenO.frequency.setValueAtTime((Math.floor(S.time/34)%2)?435:580,t);
 if(player.car&&!S.over){engO.frequency.setTargetAtTime(38+Math.abs(player.car.fwd)*15,t,.05);engG.gain.setTargetAtTime(.045,t,.1);}else engG.gain.setTargetAtTime(0,t,.1);}

export { MG, initAudio, sfxAlert, sfxBeep, sfxBoom, sfxCoin, sfxCrash, sfxFlash, sfxGun, sfxHit, sfxHonk, sfxNoise, sfxScreech, sfxShotgun, sfxThump, updAudio };
