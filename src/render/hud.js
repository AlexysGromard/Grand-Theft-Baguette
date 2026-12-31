// HUD : argent, vie, gyrophares, tutoriel ou étape de mission, minimap, compteur, messages, répliques.
import { DPR, H, W, ctx } from '../core/canvas.js';
import { pad as gamepad, padText } from '../core/pad.js';
import { S, mouse, player, pp } from '../core/state.js';
import { PI, clamp, fmt, hyp } from '../core/utils.js';
import { BOUL_LABEL, WDEF, WLABEL, nearCar, nearDoor } from '../entities/player.js';
import { doorAt } from '../systems/venues.js';
import { SEEN, heistSpot } from '../systems/heist.js';
import { NIGHT } from '../world/louvreHeist.js';
import { garageHint, homeHint } from '../systems/homes.js';
import { AF, circ, otext, rrPath } from './draw2d.js';
import { project } from './three/camera.js';
import { drawMinimap } from '../ui/minimap.js';
import { KMH, UNITS_PER_METER } from '../world/layout.js';
import { lightsOn, signalLit } from '../entities/vehicles.js';
import { STAGES, stageOf } from '../systems/drunk.js';
import { FOOD, buffLines, countOf } from '../systems/inventory.js';
import { tutoSpot } from '../systems/tutorial.js';
import { drawTuto } from '../ui/tuto.js';
import { radarAhead } from '../world/places.js';
import { stationName } from '../audio/radio.js';
import { isThirdPerson, view } from '../game/view.js';
import { isLocked, lockUnavailable } from '../ui/pointer.js';
import { boatHint } from '../systems/boats.js';
import { FEED_MS, killFeed, nearRemoteDriver } from '../net/client.js';
import { choice, storyHint, storyView, updStory } from '../ui/story.js';
import { phoneOpen } from '../ui/phone.js';
import { drawBanner, drawDialogue, drawStoryMarks, drawStoryPanel, drawUseBar } from './missionHud.js';

function bar(x, y, w, h, v, c) {
  ctx.fillStyle = 'rgba(0,0,0,.55)';
  rrPath(x - 2, y - 2, w + 4, h + 4, 4);
  ctx.fill();
  ctx.fillStyle = c;
  rrPath(x, y, Math.max(0, w * clamp(v, 0, 1)), h, 3);
  ctx.fill();
}
const BANK_LINE = 18; // hauteur de la ligne du compte courant, sous le liquide
const PHONE_SPACE = 324; // téléphone sorti : sa largeur et sa marge à droite (.ph-frame, style.css)

/** En ligne : les dernières éliminations, en haut à droite sous l'arme, le permis et les effets. */
function drawKillFeed(pad, top) {
  const now = performance.now(),
    list = killFeed(now);
  if (!list.length) return;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.font = '600 13px system-ui';
  list.forEach((k, i) => {
    const age = now - k.t,
      w = ctx.measureText(k.s).width + 20,
      y = top + i * 26;
    ctx.globalAlpha = Math.min(1, (FEED_MS - age) / 600);
    ctx.fillStyle = 'rgba(60,10,10,.72)';
    rrPath(W - pad - w, y, w, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(k.s, W - pad - 10, y + 4);
  });
  ctx.globalAlpha = 1;
}
/** Viseur au centre de l'écran en vue épaule (à pied). Plus marqué en visée. */
function drawCrosshair() {
  if (!isThirdPerson() || player.car || S.over) return;
  const x = W / 2,
    y = H / 2,
    aim = view.aiming || (mouse.down && !player.held),
    melee = !!WDEF[player.weapon].melee;
  ctx.lineCap = 'round';
  for (const [w, c] of [
    [4, 'rgba(0,0,0,.6)'],
    [2, '#fff'],
  ]) {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    if (aim && !melee) {
      const g = 5,
        l = 9;
      ctx.moveTo(x - g - l, y);
      ctx.lineTo(x - g, y);
      ctx.moveTo(x + g, y);
      ctx.lineTo(x + g + l, y);
      ctx.moveTo(x, y - g - l);
      ctx.lineTo(x, y - g);
      ctx.moveTo(x, y + g);
      ctx.lineTo(x, y + g + l);
    } else ctx.arc(x, y, aim ? 5 : 2, 0, PI * 2);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

/** Geste en cours (manger, boire, se soigner) : une petite jauge sous le viseur. */
function drawEating() {
  const e = player.eating;
  if (!e || !FOOD[e.id]) return;
  const w = 140,
    y = H / 2 + 34;
  bar(W / 2 - w / 2, y, w, 8, e.t / e.time, '#ffd23f');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  otext(`${FOOD[e.id].icon} ${FOOD[e.id].name}`, W / 2, y - 6, '600 13px system-ui', '#fff', '#000', 3);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'right';
}
/** Casse du Louvre : ce que les gardiens ont vu, et les secondes sans lasers. */
function drawHeist() {
  const h = player.heist;
  if (h?.step !== NIGHT || h.alarm) return;
  const w = 220,
    y = H / 2 - 110;
  if (h.sus > 0) {
    bar(W / 2 - w / 2, y, w, 10, Math.min(1, h.sus / SEEN), h.sus < 70 ? '#ffd23f' : '#ff5a4f');
    ctx.textBaseline = 'bottom';
    otext('👁️ ON TE VOIT', W / 2, y - 6, '18px ' + AF, '#fff', '#000', 4);
  }
  if (h.cut > 0)
    otext(
      `⚡ Lasers coupés : ${Math.ceil(h.cut / 60)} s`,
      W / 2,
      y + 24,
      '700 15px system-ui',
      '#8fe3ff',
      '#000',
      4,
    );
}
function drawHUD() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (S.fadeT > 0) {
    // passage du portail de Notre-Dame
    ctx.fillStyle = `rgba(0,0,0,${Math.min(1, S.fadeT * 1.4)})`;
    ctx.fillRect(0, 0, W, H);
    S.fadeT -= 0.025;
  }
  if (S.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${S.flash * 0.85})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (S.gasOn > 0) {
    ctx.fillStyle = 'rgba(200,235,170,.28)';
    ctx.fillRect(0, 0, W, H);
  }
  if (S.running && (player.hp < 35 || S.hurtT > 0)) {
    const g = ctx.createRadialGradient(
      W / 2,
      H / 2,
      Math.min(W, H) * 0.3,
      W / 2,
      H / 2,
      Math.max(W, H) * 0.7,
    );
    g.addColorStop(0, 'rgba(200,0,0,0)');
    g.addColorStop(1, `rgba(200,0,0,${S.hurtT > 0 ? 0.45 : 0.25 + 0.1 * Math.sin(S.time * 0.1)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  if (!S.running) return;
  updStory();
  drawStoryMarks();
  const pad = 16,
    sm = W < 640;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  otext(fmt(player.money) + ' €', W - pad, pad - 2, `${sm ? 26 : 34}px ${AF}`, '#8ee38f', '#0b2a10', 5);
  // le compte courant en petit sous le liquide : il paie aussi en boutique (carte, virement)
  otext(
    `🏦 ${fmt(player.bank)} €`,
    W - pad,
    pad + (sm ? 24 : 32),
    '600 13px system-ui',
    '#cfe9d0',
    '#0b2a10',
    3,
  );
  const top = pad + BANK_LINE;
  const bw = sm ? 140 : 200;
  bar(W - pad - bw, top + 44, bw, 11, player.hp / 100, '#e74c3c');
  if (player.armor > 0) bar(W - pad - bw, top + 61, bw, 7, player.armor / 100, '#3498db');
  for (let i = 0; i < 5; i++) {
    const x = W - pad - 12 - i * 28,
      y = top + (player.armor > 0 ? 88 : 82),
      on = i < S.wanted;
    ctx.fillStyle = 'rgba(0,0,0,.5)';
    circ(x, y, 12);
    if (on) {
      const blink = Math.floor(S.time / 10 + i) % 2;
      // fouille : gyrophares gris qui clignotent lentement, comme dans GTA
      ctx.fillStyle = S.search
        ? Math.floor(S.time / 20) % 2
          ? '#9aa3ab'
          : '#4b5058'
        : blink
          ? '#3d7bff'
          : '#ff3b3b';
      ctx.beginPath();
      ctx.arc(x, y + 3, 8, PI, 0);
      ctx.fill();
      ctx.fillRect(x - 9, y + 3, 18, 4);
    } else {
      ctx.strokeStyle = 'rgba(255,255,255,.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y + 3, 7, PI, 0);
      ctx.stroke();
    }
  }
  if (S.wanted > 5) {
    // 6e étoile cachée : l'armée. Icône à part, qui pulse en kaki et rouge
    const x = W - pad - 12 - 5 * 28 - 6,
      y = top + (player.armor > 0 ? 88 : 82),
      k = 0.5 + 0.5 * Math.sin(S.time * 0.15);
    ctx.fillStyle = `rgba(${Math.round(90 + 140 * k)},${Math.round(100 - 40 * k)},40,.9)`;
    circ(x, y, 15);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    otext('☢️', x, y + 1, '18px system-ui', '#fff', '#000', 2);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
  }
  // en voiture, on ne tient rien : c'est l'arme qui s'affiche
  const held = !player.car && player.held && FOOD[player.held],
    wl = held
      ? `${held.icon} ${held.name}  x${countOf(player, player.held)}`
      : WLABEL[player.weapon] +
        (WDEF[player.weapon].melee ? '' : '  ' + player.ammo[player.weapon]) +
        (player.weapon === 'petanque' ? padText(`  ·  ${BOUL_LABEL[player.boulMode]} (T)`) : '');
  ctx.textAlign = 'right';
  otext(wl, W - pad, top + 104, `600 15px system-ui`, '#fff', '#000', 4);
  otext(
    `🪪 Permis : ${player.permis} pts`,
    W - pad,
    top + 126,
    '600 13px system-ui',
    player.permis <= 4 ? '#ff8a80' : '#e6e6e6',
    '#000',
    3,
  );
  const dk = player.drunk,
    dl = dk.hang > 0 ? '🤕 Gueule de bois' : STAGES[stageOf(dk.alc)][1];
  if (dl || dk.fast > 0)
    otext(
      dl + (dk.fast > 0 ? '  💊 Dégrisol' : ''),
      W - pad,
      top + 146,
      '600 13px system-ui',
      dk.hang > 0 ? '#ff8a80' : '#e9d3a0',
      '#000',
      3,
    );
  // un effet par ligne : sur une seule, ils débordaient de l'écran
  const fx = buffLines(player);
  ctx.font = '600 13px system-ui';
  const fxW = Math.max(0, ...fx.map((line) => ctx.measureText(line).width));
  fx.forEach((line, i) =>
    otext(line, W - pad, top + 164 + i * 18, '600 13px system-ui', '#b8f5c0', '#000', 3),
  );
  drawEating();
  // pendant une mission, son panneau d'étape remplace celui du tutoriel
  if (player.mission) {
    // le panneau s'arrête avant la colonne de droite (vie, étoiles, arme, effets)
    ctx.font = '600 15px system-ui';
    const column = Math.max(bw, S.wanted > 5 ? 175 : 0, ctx.measureText(wl).width, fxW);
    drawStoryPanel(pad, pad, W - column - 3 * pad);
  } else if (!sm) drawTuto(pad);
  // minimap
  const ms = sm ? 150 : 200,
    mx = pad,
    my = H - ms - pad;
  drawMinimap(mx, my, ms);
  // une mission qui a sa destination (la Joconde, chez Rocco) remplace la ligne du boulot
  if (S.job && !player.mission?.target) {
    const j = S.job,
      P2 = pp(),
      d = hyp(j.x - P2.x, j.y - P2.y),
      sec = Math.max(0, Math.ceil(j.t / 60));
    const pj = project(j.x, 10, j.y);
    if (!pj.ok) {
      let ax = pj.x - W / 2,
        ay = pj.y - H / 2;
      if (pj.behind) {
        ax = -ax;
        ay = -ay;
      }
      const a2 = Math.atan2(ay, ax),
        r = Math.min(W, H) / 2 - 70;
      ctx.save();
      ctx.translate(W / 2 + Math.cos(a2) * r, H / 2 + Math.sin(a2) * r);
      ctx.rotate(a2);
      ctx.fillStyle = '#2ee86b';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(18, 0);
      ctx.lineTo(-10, -12);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-10, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    otext(
      `${j.icon} ${j.label} : ${Math.round(d / UNITS_PER_METER)} m · ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}${j.reward ? ` · ${fmt(j.reward)} €` : ''}`,
      mx,
      my - 10,
      '700 15px system-ui',
      sec < 15 ? '#ff8a80' : '#2ee86b',
      '#000',
      4,
    );
  }
  // zone
  if (S.zoneT > 0) {
    ctx.globalAlpha = Math.min(1, S.zoneT / 40);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    // en voiture, le nom du quartier passe au-dessus du compte-tours
    const zy = player.car && !S.over ? H - pad - 2 * tachoR() - 40 : H - pad;
    otext(S.zone, W - pad, zy, `italic ${sm ? 22 : 30}px ${AF}`, '#fff', '#000', 5);
    ctx.globalAlpha = 1;
  }
  // compteur
  const R = tachoR(),
    dialogueTop = drawDialogue(
      { w: mx + ms + 8, h: pad + ms + 12 },
      player.car && !S.over ? { w: pad + 2 * R + 16, h: pad + 2 * R + 60 } : null,
      phoneOpen() ? W - PHONE_SPACE : W,
    );
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  let hint = '';
  if (player.car && !S.over) {
    const c = player.car,
      kmh = Math.round(Math.abs(c.fwd) * KMH);
    // zone radar : de 300 m avant le radar (dans son sens) jusqu'à son passage, limite affichée tout du long
    const ahead = radarAhead(c.x, c.y, c.a),
      lim = ahead && ahead.r.lim + (S.event?.radar || 0),
      dr = ahead?.d;
    // compte-tours en bas à droite, nom du véhicule et radio dessous
    const tx = W - pad - R - 6;
    drawTacho(c, tx, H - pad - R - 24, R, kmh, lim && kmh > lim);
    // témoins au-dessus du compteur : clignotants, warnings, pleins phares
    const wy = H - pad - 2 * R - 34;
    if (signalLit(c)) {
      if (c.sig !== 1)
        otext('◀', tx - R * 0.45, wy, `700 ${Math.round(R * 0.3)}px system-ui`, '#3ddc5a', '#000', 3);
      if (c.sig !== -1)
        otext('▶', tx + R * 0.45, wy, `700 ${Math.round(R * 0.3)}px system-ui`, '#3ddc5a', '#000', 3);
    }
    // phares : jaune allumés, bleu en pleins phares, gris éteints
    otext(
      '≡D',
      tx,
      wy,
      `800 ${Math.round(R * 0.22)}px system-ui`,
      c.beam ? '#4d8bff' : lightsOn(c) ? '#ffd23f' : '#6b6f76',
      '#000',
      3,
    );
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    otext(
      `${c.m.name}${c.hp < 40 ? ' · 💨 fumante' : ''}${stationName() ? ' · 📻 ' + stationName() : ''}`,
      W - pad,
      H - pad + 2,
      '600 13px system-ui',
      '#ddd',
      '#000',
      3,
    );
    if (lim) {
      const fast = kmh > lim;
      otext(
        `🐺 Coyote : radar ${lim} à ${Math.round(dr / UNITS_PER_METER)} m${fast ? ' - ralentis !' : ''}`,
        W / 2,
        Math.min(H - 24, dialogueTop - 30),
        `700 ${fast ? 18 : 15}px system-ui`,
        fast ? '#ff5a4f' : '#ffd23f',
        '#000',
        4,
      );
    }
    const d = nearDoor(player),
      g = !d && garageHint(player),
      story = storyHint();
    if (story) hint = story;
    else if (d) hint = 'E — ' + d.name;
    else if (g) hint = g;
    else if (c.burn) hint = '🔥 Burn ! Lâche Espace pour un départ canon';
    else if (c.wheelieT > 30) hint = `🏍️ Wheeling ! ${(c.wheelieT / 60).toFixed(1)} s`;
  } else if (!S.over) {
    const tuto = tutoSpot(player),
      story = !tuto && storyHint(),
      d = !tuto && !story && nearDoor(player),
      spot = !tuto && !story && !d && heistSpot(player),
      portal = !tuto && !story && !d && !spot && doorAt(player),
      home = !tuto && !story && !d && !spot && !portal && homeHint(player);
    if (tuto) hint = tuto.hint;
    else if (story) hint = story;
    else if (d)
      hint =
        (d.home
          ? 'E - '
          : d.kind === 'bonneteau'
            ? 'E - Jouer : '
            : d.kind === 'metro'
              ? 'E - Prendre le '
              : 'E - Entrer : ') + d.name;
    else if (spot) hint = spot.hint;
    else if (portal) hint = portal.hint;
    else if (home) hint = home;
    else {
      const c = nearCar(player),
        r = !c && nearRemoteDriver();
      if (c) hint = `F — ${c.driver ? 'Voler' : 'Prendre'} : ${c.m.name}${c.m.police ? ' (🚨 risqué)' : ''}`;
      else if (r) hint = `F — Éjecter ${r.name} (${r.car.m.name})`;
    }
  }
  if (player.mission?.use) hint = player.mission.use.hint;
  if (!hint) hint = boatHint();
  // répliques et choix en bas : les indices passent au-dessus
  const hintY = Math.min(player.car ? H - 112 : H - 24, dialogueTop - 6);
  if (hint) otext(padText(hint), W / 2, hintY, '700 15px system-ui', '#fff', '#000', 4);
  drawUseBar(hintY - 34);
  drawCrosshair();
  const canLock = isThirdPerson() && !isLocked() && !lockUnavailable() && !gamepad.on && !choice();
  if (canLock && !S.over && !S.shop && !S.mapOpen && !S.paused) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    otext('🖱️ Clique pour contrôler la caméra', W / 2, H * 0.62, '700 16px system-ui', '#fff', '#000', 4);
  }
  drawHeist();
  if (player.arrest > 0) {
    const w = 220;
    bar(W / 2 - w / 2, H / 2 + 60, w, 10, player.arrest / 100, '#3d7bff');
    ctx.textBaseline = 'bottom';
    otext("LES MAINS EN L'AIR ! (fuis !)", W / 2, H / 2 + 54, '18px ' + AF, '#fff', '#000', 4);
  }
  drawKillFeed(pad, top + 172 + Math.max(0, fx.length - 1) * 18);
  // toasts, retenus le temps d'une réplique
  ctx.textBaseline = 'top';
  storyView.toasts.forEach((t, i) => {
    ctx.globalAlpha = Math.min(1, t.t / 30);
    ctx.font = '600 14px system-ui';
    const s = padText(t.s),
      w = Math.min(W - 40, ctx.measureText(s).width + 24),
      y = pad + i * 32 + (sm ? 0 : 4);
    ctx.fillStyle = 'rgba(10,12,18,.78)';
    rrPath(W / 2 - w / 2, y, w, 26, 8);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.fillText(s, W / 2, y + 5);
  });
  ctx.globalAlpha = 1;
  drawBanner();
  if (S.big) {
    const b = S.big,
      a = Math.min(1, b.life / 25),
      sc = 1 + Math.max(0, (b.life - b.max + 12) / 12) * 0.3;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(W / 2, H * 0.3);
    ctx.scale(sc, sc);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    otext(b.t, 0, 0, `${sm ? 40 : 64}px ${AF}`, b.c, '#000', 8);
    otext(b.s, 0, sm ? 36 : 50, '700 16px system-ui', '#fff', '#000', 4);
    ctx.restore();
  }
  if (S.over) {
    const dead = S.over.type === 'dead',
      a = Math.min(1, (220 - S.over.t) / 40);
    ctx.fillStyle = `rgba(${dead ? '60,0,0' : '0,10,50'},${0.55 * a})`;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    otext(
      dead ? "T'ES MORT" : 'GARDE À VUE',
      W / 2,
      H / 2 - 20,
      `${sm ? 52 : 88}px ${AF}`,
      dead ? '#ef4135' : '#5d9bff',
      '#000',
      10,
    );
    otext(
      dead
        ? "Direction l'hôpital Sainte-Baguette… merci la Sécu."
        : "Les flics t'ont chopé. 48 h au poste, mon grand.",
      W / 2,
      H / 2 + 44,
      '700 17px system-ui',
      '#fff',
      '#000',
      4,
    );
    ctx.globalAlpha = 1;
  }
}

/*
 * Compte-tours : cadran à aiguille (en milliers de tours par minute) avec zone rouge, vitesse au centre
 * et rapport engagé. Le régime affiché suit le régime simulé (c.rpm, 0 = ralenti, 1 = rupteur).
 */
const REDLINE = {
  small: 5500,
  scooter: 9000,
  city: 6500,
  sport: 7500,
  super: 8500,
  diesel: 4500,
  truck: 2600,
  moto: 11500,
  electric: 16000,
};
const IDLE = {
  small: 900,
  scooter: 1500,
  city: 800,
  sport: 900,
  super: 1000,
  diesel: 750,
  truck: 600,
  moto: 1300,
  electric: 500,
};
const DIAL_FROM = Math.PI * 0.75, // aiguille au repos : en bas à gauche
  DIAL_SWEEP = Math.PI * 1.5; // 270 degrés, ouvert vers le bas
let needle = 0;
const tachoR = () => (W < 640 ? 46 : 62);
function drawTacho(c, x, y, R, kmh, overLimit) {
  const red = REDLINE[c.m.sound] || 6500,
    idle = IDLE[c.m.sound] || 800,
    top = Math.ceil(red / 1000) + 1, // graduation max en milliers
    rpm = idle + Math.max(0, Math.min(1.05, c.rpm || 0)) * (red - idle);
  needle += (rpm - needle) * 0.35; // aiguille lissée
  const ang = (v) => DIAL_FROM + (Math.min(v, top * 1000) / (top * 1000)) * DIAL_SWEEP;

  ctx.save();
  // fond
  ctx.fillStyle = 'rgba(10,12,16,0.88)';
  ctx.beginPath();
  ctx.arc(x, y, R + 6, 0, PI * 2);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.stroke();
  // zone rouge
  ctx.lineWidth = R * 0.09;
  ctx.strokeStyle = '#d63a30';
  ctx.beginPath();
  ctx.arc(x, y, R * 0.9, ang(red), ang(top * 1000));
  ctx.stroke();
  // graduations
  ctx.strokeStyle = '#e8e8e8';
  ctx.fillStyle = '#e8e8e8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(R * 0.2)}px system-ui`;
  for (let k = 0; k <= top * 2; k++) {
    const a = ang(k * 500),
      major = k % 2 === 0,
      r0 = R * (major ? 0.74 : 0.8);
    ctx.lineWidth = major ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
    ctx.lineTo(x + Math.cos(a) * R * 0.92, y + Math.sin(a) * R * 0.92);
    ctx.stroke();
    if (major) ctx.fillText(String(k / 2), x + Math.cos(a) * R * 0.57, y + Math.sin(a) * R * 0.57);
  }
  // vitesse dans l'ouverture du bas du cadran (là où l'aiguille ne va jamais)
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${Math.round(R * 0.12)}px system-ui`;
  ctx.fillStyle = '#889';
  ctx.fillText('tr/min x1000', x, y - R * 0.32);
  const speedColor = overLimit ? '#ff5a4f' : '#fff';
  otext(String(kmh), x, y + R * 0.5, `${Math.round(R * 0.42)}px ${AF}`, speedColor, '#000', 4);
  ctx.font = `600 ${Math.round(R * 0.14)}px system-ui`;
  ctx.fillStyle = '#aab';
  ctx.fillText('km/h', x, y + R * 0.82);
  // aiguille
  const a = ang(needle);
  ctx.strokeStyle = needle > red ? '#ff3b30' : '#ff7a1a';
  ctx.lineWidth = Math.max(2, R * 0.05);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(a) * R * 0.12, y - Math.sin(a) * R * 0.12);
  ctx.lineTo(x + Math.cos(a) * R * 0.86, y + Math.sin(a) * R * 0.86);
  ctx.stroke();
  // moyeu de l'aiguille avec le rapport engagé
  ctx.fillStyle = '#16181d';
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, R * 0.17, 0, PI * 2);
  ctx.fill();
  ctx.stroke();
  const gear = c.fwd < -0.2 ? 'R' : Math.abs(c.fwd) < 0.2 && !c.thr ? 'N' : String(c.gear || 1);
  ctx.fillStyle = '#ffd23f';
  ctx.font = `${Math.round(R * 0.24)}px ${AF}`;
  ctx.fillText(gear, x, y + 1);
  ctx.restore();
}

export { drawHUD };
