// Voitures de police : apparition, navigation et poursuite.
import { S, player, pp, viewR } from '../core/state.js';
import { PI, angDiff, clamp, hyp, pick, rand, ri } from '../core/utils.js';
import { COP_SAY, CRS_SAY, makePed, say } from './peds.js';
import { carPhysics, makeCar } from './vehicles.js';
import { collideCircle, los } from '../world/city.js';
import { LANE, RC, SEG, WORLD } from '../world/layout.js';

/* police */
function roadPointNear(P,dmin,dmax){
 for(let t=0;t<50;t++){
  const h=Math.random()<.5,k=ri(0,5),al=rand(80,WORLD-80),lane=pick([-1,1])*LANE;
  const x=h?al:RC(k)+lane,y=h?RC(k)+lane:al;const d=hyp(x-P.x,y-P.y);
  if(d<dmin||d>dmax)continue;
  if(Math.abs(y-RC(2))<70&&x>1650&&x<2320)continue;
  return{x,y,a:h?(P.x>x?0:PI):(P.y>y?PI/2:-PI/2)};
 }return null;
}
function spawnCopCar(model){const P=pp();const q=roadPointNear(P,viewR()+60,1300);if(!q)return;
 const c=makeCar(model,q.x,q.y,q.a);c.cop=true;c.driver=true;c.siren=true;c.vx=Math.cos(q.a)*4;c.vy=Math.sin(q.a)*4;S.cars.push(c);}
function deploy(c){c.deployed=true;const n=c.m.crs?3:ri(1,2),lx=Math.sin(c.a),ly=-Math.cos(c.a);
 for(let i=0;i<n;i++){const p=makePed(c.m.crs?'crs':'cop',c.x+lx*(c.m.w/2+10)+rand(-10,10),c.y+ly*(c.m.w/2+10)+rand(-10,10));p.state='chase';p.van=true;collideCircle(p,0,0,7);if(i===0)say(p,pick(c.m.crs?CRS_SAY:COP_SAY));S.peds.push(p);}}
function navTarget(e,P){
 if(e.navT>0){e.navT--;return e.nav;}
 e.navT=12;
 if(hyp(P.x-e.x,P.y-e.y)<180||los(e.x,e.y,P.x,P.y)){e.nav=null;return null;}
 const fi=(e.x-64)/SEG,fj=(e.y-64)/SEG,i=clamp(Math.round(fi),0,5),j=clamp(Math.round(fj),0,5);
 const pi=clamp(Math.round((P.x-64)/SEG),0,5),pj=clamp(Math.round((P.y-64)/SEG),0,5),ix=RC(i),iy=RC(j);
 const onH=Math.abs(e.y-iy)<90,onV=Math.abs(e.x-ix)<90;let tx,ty;
 if(hyp(e.x-ix,e.y-iy)<90){
  if(i===pi&&j===pj){e.nav=null;return null;}
  const di=pi-i,dj=pj-j;if(Math.abs(di)>=Math.abs(dj)){tx=RC(i+Math.sign(di));ty=iy;}else{tx=ix;ty=RC(j+Math.sign(dj));}
 }else if(onH){const ia=clamp(Math.floor(fi),0,5),ib=clamp(Math.ceil(fi),0,5);const da=Math.abs(RC(ia)-P.x)+Math.abs(iy-P.y),db=Math.abs(RC(ib)-P.x)+Math.abs(iy-P.y);tx=da<db?RC(ia):RC(ib);ty=iy;}
 else if(onV){const ja=clamp(Math.floor(fj),0,5),jb=clamp(Math.ceil(fj),0,5);const da=Math.abs(RC(ja)-P.y)+Math.abs(ix-P.x),db=Math.abs(RC(jb)-P.y)+Math.abs(ix-P.x);ty=da<db?RC(ja):RC(jb);tx=ix;}
 else{tx=ix;ty=iy;}
 e.nav={x:tx,y:ty};return e.nav;
}
function updCopCar(c,dt){
 const P=pp();
 if(S.wanted===0){c.siren=false;carPhysics(c,.5,0,false,dt);if(hyp(P.x-c.x,P.y-c.y)>1300)c.remove=true;return;}
 c.siren=true;
 const d=hyp(P.x-c.x,P.y-c.y),nav=navTarget(c,P),tx=nav?nav.x:P.x,ty=nav?nav.y:P.y;
 const diff=angDiff(c.a,Math.atan2(ty-c.y,tx-c.x));
 let thr=1,steer=clamp(diff*2.2,-1,1);
 if(!player.car&&d<170&&!nav){thr=c.fwd>.3?-1:0;if(Math.abs(c.fwd)<.7&&!c.deployed)deploy(c);}
 else if(Math.abs(diff)>1.4&&d<260)thr=.4;
 if(c.rev>0){c.rev-=dt;thr=-1;steer=-steer;}
 else if(thr>.5&&Math.abs(c.fwd)<.4){c.stuck+=dt;if(c.stuck>70){c.rev=50;c.stuck=0;}}else c.stuck=0;
 carPhysics(c,thr,steer,false,dt);
}

export { deploy, navTarget, spawnCopCar, updCopCar };
