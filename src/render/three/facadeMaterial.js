// Matériau des façades. Un seul shader pour tous les immeubles, donc un seul appel de dessin : à partir de la
// position sur le mur, il calcule les fenêtres en retrait, les menuiseries, les vitres, la pièce derrière et les
// joints de la pierre. Le relief qui dépasse du mur (corniches, balcons, garde-corps) est en vraie géométrie, dans facades.js.
import * as T from 'three';
import { BAY, FLOOR, GROUND } from '../../world/buildings.js';
import { lit, patchShader } from './materials.js';
import { LAYER, SURFACE_GLSL, WORLD_POS, surfaceUniforms } from './surfaces.js';

/** Styles de mur, dans l'ordre attendu par le shader. */
const WALL = Object.fromEntries(
  [
    'haussmann',
    'faubourg',
    'brique',
    'cour', // enduit simple des façades sur cour
    'pignon', // mur mitoyen aveugle
    'bureaux', // hôpital, commissariat, garage
    'cite', // barres et tours en béton
    'pavillon',
    'palais', // palais de Chaillot : hautes baies
    'vitrine', // le quadrilatère entier est une vitre de boutique
    'porte', // porte cochère
    'lucarne',
  ].map((k, i) => [k, i]),
);

const uLit = { value: 0 }; // 0 le jour, 1 en pleine nuit : lampes allumées derrière les vitres
const n1 = (v) => v.toFixed(1),
  layer = (k) => `${LAYER[k].i}.0`,
  mean = (k) =>
    `vec3(${LAYER[k].mean
      .toArray()
      .map((v) => v.toFixed(4))
      .join(', ')})`;

const PARS = `
varying vec3 vWall;
flat varying vec4 vLook; // sans interpolation : un bit d'écart sur la graine changerait tous les tirages
uniform float uLit;
${SURFACE_GLSL}
const vec2 CELL = vec2(${n1(BAY)}, ${n1(FLOOR)});
// ce que la façade renvoie à l'éclairage
vec3 fNormal = vec3(0.0), fEmit = vec3(0.0);
float fRough = 0.9, fSun = 1.0, fAo = 1.0, fGlass = 0.0, fHorizon = 0.0;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// part du pixel couverte par la bande [lo, hi], w = largeur du pixel
float band(float x, float lo, float hi, float w) {
  return clamp((x - lo) / w + 0.5, 0.0, 1.0) - clamp((x - hi) / w + 0.5, 0.0, 1.0);
}
float rect(vec2 p, vec4 r, vec2 w) { return band(p.x, r.x, r.z, w.x) * band(p.y, r.y, r.w, w.y); }
// joint de largeur j tous les s, avec le même calcul de couverture
float joint(float x, float s, float j, float w) {
  float d = abs(fract(x / s + 0.5) - 0.5) * s;
  return clamp((j * 0.5 - d) / w + 0.5, 0.0, 1.0) * min(1.0, j / w);
}

// Pièce derrière la vitre : on suit le regard jusqu'aux murs d'une boîte. q : point sur la vitre, s : pente du
// regard par unité de profondeur, room : largeur, hauteur, profondeur. Renvoie la couleur, alpha = clarté de la lampe.
vec4 roomAt(vec2 q, vec2 s, vec3 room, float id) {
  vec2 far = mix(vec2(0.0), room.xy, step(0.0, s)),
    t2 = abs(far - q) / max(abs(s), 1e-4);
  float t = min(room.z, min(t2.x, t2.y));
  vec3 p = vec3(q + s * t, t);
  float h = hash(vec2(id, 3.1)), k = hash(vec2(id, 7.7));
  vec3 paper = mix(mix(vec3(0.62, 0.55, 0.44), vec3(0.46, 0.5, 0.46), step(0.4, h)), vec3(0.5, 0.4, 0.33), step(0.8, h)),
    c = paper;
  if (t == t2.y) c = s.y > 0.0 ? vec3(0.72) : vec3(0.27, 0.17, 0.1);
  else if (t == room.z) {
    // mur du fond : une porte ou une bibliothèque, un cadre
    vec2 m = p.xy / room.xy;
    if (abs(m.x - 0.25 - 0.5 * k) < 0.13 && m.y < 0.68) c = mix(vec3(0.3, 0.2, 0.13), vec3(0.7), step(0.5, k));
    else if (abs(m.x - 0.8 + 0.5 * k) < 0.1 && abs(m.y - 0.55) < 0.12) c = vec3(0.16, 0.2, 0.26) + 0.3 * h;
  }
  // meubles : une masse sombre au bas des murs
  if (p.y < 9.0 && t < t2.y && hash(vec2(floor((t < room.z ? p.z + 90.0 : p.x) / 9.0), id)) > 0.45) c *= 0.45;
  vec3 lamp = p - vec3(room.x * 0.5, room.y - 7.0, room.z * 0.5);
  return vec4(c, 1.0 / (1.0 + dot(lamp, lamp) / 260.0));
}
// Boutique : rayonnages au fond, articles posés derrière la vitre.
vec4 shopAt(vec2 q, vec2 s, vec3 room, float id) {
  vec4 c = roomAt(q, s, room, id);
  vec2 p = q + s * room.z;
  if (p.x > 0.0 && p.x < room.x && p.y > 0.0 && p.y < room.y) {
    vec2 shelf = vec2(p.x / 3.2, p.y / 7.0), g = floor(shelf);
    float r = hash(g + id);
    c.rgb = fract(shelf.y) < 0.12 ? vec3(0.4, 0.28, 0.18)
      : fract(shelf.y) < 0.3 + 0.6 * r && r > 0.15 ? mix(vec3(0.5, 0.14, 0.09), vec3(0.75, 0.68, 0.45), hash(g.yx + id)) * (0.5 + r)
      : vec3(0.16, 0.12, 0.09);
  }
  vec2 d = q + s * 7.0;
  float col = floor(d.x / 5.0), r = hash(vec2(col, id));
  if (d.y < 3.0) c.rgb = vec3(0.5, 0.4, 0.3);
  else if (r > 0.3 && d.y < 5.0 + 9.0 * r && abs(fract(d.x / 5.0) - 0.5) < 0.36)
    c = vec4(mix(vec3(0.62, 0.42, 0.2), vec3(0.3, 0.42, 0.5), hash(vec2(id, col))) * (0.6 + 0.6 * r), 0.7);
  return c;
}`;

const COLOR = `
vec3 fw = ${WORLD_POS}, wallN = vNormal * mat3(viewMatrix), eye = -(vViewPosition * mat3(viewMatrix));
bool sideways = abs(wallN.x) > 0.5;
vec3 along = sideways ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
fNormal = wallN;
int style = int(vLook.x + 0.5);
float seed = vLook.y, a = vWall.x, y = vWall.y, high = vLook.z, bays = vLook.w, dist = length(vViewPosition);
vec2 pw = max(fwidth(vWall.xy), 1e-3), pos = vec2(dot(fw, along), -fw.y);
// regard et soleil par unité de profondeur, dans le repère du mur
vec2 slope = clamp(vec2(dot(eye, along), eye.y) / max(-dot(eye, wallN), 0.02 * dist), -9.0, 9.0);
#if NUM_SUN_LIGHTS > 0
vec3 sunW = sunLights[0].direction * mat3(viewMatrix);
vec2 sunSlope = clamp(vec2(dot(sunW, along), sunW.y) / max(dot(sunW, wallN), 0.05), -9.0, 9.0);
#else
vec2 sunSlope = vec2(0.0);
#endif
float detail = smoothstep(900.0, 250.0, dist);
fAo = vWall.z;
fHorizon = clamp((190.0 + 90.0 * hash(vec2(floor(pos.x / 170.0), seed)) - fw.y) / 230.0, 0.0, 1.2);

float base = style == ${WALL.cite} || style == ${WALL.pavillon} ? 0.0 : ${n1(GROUND)};
bool pane = style >= ${WALL.vitrine}, ground = !pane && y < base;
vec2 id = vec2(floor(a / CELL.x), floor((y - base) / CELL.y)), c = vec2(a, y - base) - id * CELL;
// ouverture dans la travée, profondeur du retrait
vec4 hole = vec4(12.5, 5.5, 27.5, 32.5);
float deep = 4.6;
if (style == ${WALL.faubourg} || style == ${WALL.pavillon} || style == ${WALL.cour}) hole = vec4(14.0, 9.0, 26.0, 30.0);
else if (style == ${WALL.brique}) { hole = vec4(10.5, 9.0, 29.5, 31.0); deep = 3.4; }
else if (style == ${WALL.palais}) { hole = vec4(9.0, 0.0, 31.0, 37.5); deep = 7.0; }
else if (style == ${WALL.bureaux}) { hole = vec4(4.0, 10.0, 36.0, 32.0); deep = 2.4; }
else if (style == ${WALL.cite}) { hole = vec4(9.0, 11.0, 31.0, 30.0); deep = 2.2; }
bool open = id.x >= 0.0 && id.x < bays && y - base + 0.5 < floor((high - base) / CELL.y + 0.02) * CELL.y;
if (ground) {
  // rez-de-chaussée sans boutique : fenêtres hautes à barreaux, une travée sur deux
  id.y = -1.0;
  c.y = y;
  hole = vec4(12.5, 18.0, 27.5, 44.0);
  if (style == ${WALL.bureaux}) hole = vec4(4.0, 12.0, 36.0, 46.0);
  open = open && (style == ${WALL.bureaux} || (seed < 0.0 && mod(id.x, 2.0) == 0.0));
}
if (style == ${WALL.pignon}) open = false;
if (pane) {
  id = vec2(0.0);
  c = vec2(a, y);
  hole = vec4(0.0, 0.0, bays, high);
  deep = style == ${WALL.vitrine} ? 0.0 : 3.0;
  if (style == ${WALL.lucarne}) hole = vec4(1.2, 0.6, bays - 1.2, high - 0.8);
  open = true;
}
seed = abs(seed);
float cell = hash(id + seed * 91.7), cover = open ? rect(c, hole, pw) : 0.0;

/* ---- le mur ---- */
vec3 tint = diffuseColor.rgb, wall = tint;
float big = texture2D(uNoise, pos / 1900.0 + seed).r, mid = texture2D(uNoise, pos / 260.0 + seed).r,
  run = texture2D(uNoise, vec2(pos.x / 36.0, pos.y / 520.0)).r;
vec2 dx = dFdx(pos), dy = dFdy(pos);
if (cover < 1.0) {
  Surface m;
  if (style == ${WALL.brique} && !(ground && y < 12.0)) {
    // appareil de briques : boutisses et panneresses, joints clairs
    float row = floor(y / 1.1), bx = a / 3.4 + 0.5 * mod(row, 2.0), far = clamp(max(pw.x, pw.y) / 0.5, 0.0, 1.0);
    float mortar = max(joint(y, 1.1, 0.16, pw.y), joint(bx * 3.4, 3.4, 0.18, pw.x));
    wall *= mix(0.72 + 0.56 * hash(vec2(floor(bx), row)), 1.0, far);
    wall = mix(wall, vec3(0.5, 0.45, 0.38), mortar * 0.75);
    m = surface(${layer('plaster')}, pos, 30.0, dx, dy, detail);
    wall *= m.color / ${mean('plaster')};
    // bandeau et linteaux de béton
    float slab = ground ? 0.0 : band(c.y, 34.6, 37.5, pw.y);
    wall = mix(wall, vec3(0.5, 0.47, 0.41), max(slab, rect(c, hole + vec4(-1.6, -1.8, 1.6, 0.0), pw) * step(0.5, float(open))));
  } else if (style == ${WALL.haussmann} || style == ${WALL.palais} || ground && style != ${WALL.cour} && style != ${WALL.bureaux}) {
    m = surface(${layer('stone')}, pos, 40.0, dx, dy, detail);
    wall *= m.color / ${mean('stone')};
    // pierre de taille ; au rez-de-chaussée, bossages aux joints creux
    vec2 block = ground ? vec2(20.0, ${n1(GROUND / 6)}) : vec2(CELL.x / 3.0, CELL.y / 6.0);
    float row = floor(y / block.y + (ground ? 0.0 : 0.013)), bx = a + block.x * 0.5 * mod(row, 2.0), wide = ground ? 0.9 : 0.22,
      jy = joint(ground ? y : y - base, block.y, wide, pw.y), jx = joint(bx, block.x, ground ? 0.5 : 0.2, pw.x);
    wall *= 0.9 + 0.2 * mix(hash(vec2(floor(bx / block.x), row) + seed), 0.5, clamp(pw.x / 6.0, 0.0, 1.0));
    wall *= 1.0 - (ground ? 0.62 : 0.35) * max(jy, jx);
    if (ground) {
      float f = fract(y / block.y);
      fNormal.y += detail * 0.7 * (smoothstep(0.88, 0.97, f) - smoothstep(0.12, 0.03, f));
      if (y < 9.0) wall *= 0.8;
    } else if (open) {
      // chambranle mouluré, clé, appui et bandeau d'étage
      vec4 trim = hole + vec4(-2.6, -0.6, 2.6, 2.8);
      float t = rect(c, trim, pw), e = min(min(c.x - trim.x, trim.z - c.x), trim.w - c.y);
      wall = mix(wall, tint * 1.12, t * 0.75);
      wall *= 1.0 - 0.3 * t * band(e, 1.1, 1.5, max(pw.x, pw.y));
      fNormal += along * sign(c.x - 20.0) * detail * t * 0.5 * smoothstep(0.7, 0.0, e);
      wall *= 1.0 - 0.35 * rect(c, vec4(trim.xy - vec2(0.8, 0.0), trim.z + 0.8, trim.w + 0.6), pw) * (1.0 - t);
    }
    if (!ground) {
      float sill = band(c.y, 0.0, 1.7, pw.y);
      wall = mix(wall, tint * 1.1, sill * 0.7) * (1.0 - 0.4 * band(c.y, 35.9, 37.5, pw.y));
      fNormal.y += detail * sill * 0.5 * (c.y - 0.6);
    }
    // denticules sous la corniche
    wall *= 1.0 - 0.45 * band(y, high - 7.0, high - 4.5, pw.y) * mix(step(0.5, fract(a / 2.6)), 0.5, clamp(pw.x, 0.0, 1.0));
  } else if (style == ${WALL.cite} || style == ${WALL.bureaux}) {
    m = surface(${layer('plaster')}, pos, 52.0, dx, dy, detail);
    wall *= m.color / ${mean('plaster')};
    wall *= 1.0 - 0.3 * max(joint(y - base, CELL.y, 0.5, pw.y), joint(a, CELL.x, 0.4, pw.x));
    // allèges plus sombres sous les fenêtres des barres
    if (style == ${WALL.cite}) wall *= 1.0 - 0.2 * band(c.y, 1.0, 10.6, pw.y) * band(c.x, 6.0, 34.0, pw.x);
  } else {
    m = surface(${layer('plaster')}, pos, 40.0, dx, dy, detail);
    wall *= m.color / ${mean('plaster')};
    if ((style == ${WALL.faubourg} || style == ${WALL.pavillon}) && !ground && open) {
      // volets rabattus de part et d'autre
      vec3 paint = seed < 0.25 ? vec3(0.05, 0.14, 0.08) : seed < 0.5 ? vec3(0.15, 0.2, 0.28) : seed < 0.75 ? vec3(0.26, 0.09, 0.04) : vec3(0.5, 0.47, 0.4);
      vec4 leaf = c.x < 20.0 ? vec4(6.6, 8.4, 13.2, 30.6) : vec4(26.8, 8.4, 33.4, 30.6);
      float s = rect(c, leaf, pw), e = min(min(c.x - leaf.x, leaf.z - c.x), min(c.y - leaf.y, leaf.w - c.y)),
        slat = fract(c.y / 1.15), fine = clamp(pw.y / 0.8, 0.0, 1.0);
      wall *= 1.0 - 0.45 * rect(c, leaf + vec4(-0.2, -1.1, 0.5, 0.0), pw) * (1.0 - s);
      vec3 wood = paint * (e < 0.9 ? 1.1 : mix(0.55 + 0.75 * slat, 0.92, fine)) * (0.8 + 0.4 * mid);
      wall = mix(wall, wood, s);
      if (e > 0.9) fNormal.y += s * detail * 0.6 * (1.0 - fine);
      m.rough = mix(m.rough, 0.6, s);
    }
    if (open && !ground) {
      vec4 trim = hole + vec4(-1.4, -1.4, 1.4, 1.6);
      if (style != ${WALL.cour}) wall = mix(wall, vec3(0.56, 0.52, 0.45), rect(c, trim, pw) * 0.85);
    }
    if (style == ${WALL.pignon}) {
      // conduits de cheminée et traces de l'immeuble disparu
      float flue = joint(a + 9.0 * big, 31.0, 7.0, max(pw.x, 0.8));
      wall *= 1.0 - 0.28 * flue * smoothstep(0.2, 0.8, y / high + 0.4 * (mid - 0.5));
      wall *= mix(vec3(1.0), vec3(0.86, 0.8, 0.72), smoothstep(0.5, 0.62, big));
    }
  }
  // salissures : coulures sous les corniches, les appuis et les balcons, éclaboussures en bas, patine par plaques
  float under = smoothstep(26.0, 0.0, high - y) * 0.6 + smoothstep(14.0, 0.0, y) * 0.5;
  if (open && !ground) under += band(c.x, hole.x - 3.0, hole.z + 3.0, 2.0) * smoothstep(hole.y - 13.0, hole.y, c.y) * step(c.y, hole.y) * 0.8;
  wall *= 1.0 - clamp(under, 0.0, 1.0) * smoothstep(0.3, 0.75, run) * 0.6;
  wall *= mix(vec3(1.0), vec3(0.74, 0.7, 0.64), smoothstep(0.42, 0.72, mid * 0.6 + big * 0.4) * 0.55 + 0.35 * smoothstep(0.55, 0.8, run));
  fNormal += (along * m.n.x + vec3(0.0, m.n.y, 0.0)) * 0.9;
  fRough = clamp(m.rough, 0.45, 1.0);
}

/* ---- l'ouverture ---- */
if (cover > 0.0) {
  vec3 hollow;
  float rough = 0.6, sunK = 1.0, glass = 0.0, ao = 1.0;
  vec3 glow = vec3(0.0), n = wallN;
  vec2 p = clamp(c, hole.xy, hole.zw), q = p + slope * deep;
  if (q.x < hole.x || q.x > hole.z || q.y < hole.y || q.y > hole.w) {
    // tableau de la fenêtre : le côté, le linteau ou l'appui
    vec2 lim = mix(hole.xy, hole.zw, step(0.0, slope)), t = abs(lim - p) / max(abs(slope), 1e-4);
    bool jamb = t.x < t.y;
    float d = min(t.x, t.y);
    vec2 h = p + slope * d;
    n = jamb ? -along * sign(slope.x) : vec3(0.0, -sign(slope.y), 0.0);
    vec2 out2 = h + sunSlope * d;
    sunK = rect(out2, hole, vec2(0.4));
    ao = mix(0.9, 0.5, d / deep);
    hollow = (style == ${WALL.porte} || style == ${WALL.lucarne} ? tint : mix(tint, vec3(0.55), 0.25)) * 0.95;
    rough = 0.9;
  } else {
    vec2 sq = q + sunSlope * deep;
    sunK = rect(sq, hole, vec2(0.35));
    ao = 0.8;
    vec2 size = hole.zw - hole.xy, r = q - hole.xy;
    float e = min(min(r.x, size.x - r.x), min(r.y, size.y - r.y)), px = max(pw.x, pw.y), wood = 0.0;
    if (style == ${WALL.porte}) {
      // porte cochère : deux vantaux à panneaux moulurés, imposte vitrée
      float half_ = size.x * 0.5, vx = abs(r.x - half_), panelY = r.y < 9.0 ? r.y - 1.6 : r.y < 20.0 ? r.y - 10.4 : r.y - 21.4;
      float top = r.y < 9.0 ? 6.0 : r.y < 20.0 ? 8.4 : size.y - 30.0;
      float pe = min(min(vx - 1.7, half_ - 1.8 - vx), min(panelY, top - panelY));
      hollow = tint * (0.85 + 0.3 * mid) * (1.0 - 0.5 * band(pe, -0.35, 0.25, px)) * (1.0 - 0.7 * band(vx, -0.5, 0.25, px));
      n += (along * sign(r.x - half_) * sign(vx - half_ * 0.5) ) * 0.4 * band(pe, 0.2, 1.0, px);
      vec2 knob = vec2(vx - 2.6, r.y - 14.5);
      if (dot(knob, knob) < 0.7) { hollow = vec3(0.7, 0.45, 0.12); rough = 0.3; }
      rough = min(rough, 0.45);
      wood = r.y > size.y - 8.0 && e > 1.2 && joint(r.x, 6.0, 0.7, px) < 0.5 ? 0.0 : 1.0;
    } else if (style == ${WALL.vitrine}) {
      wood = max(joint(r.x - size.x * 0.5, 24.0, 0.7, px), band(r.y, size.y - 7.6, size.y - 6.8, px));
      hollow = tint;
    } else if (style == ${WALL.bureaux} || style == ${WALL.cite}) {
      wood = max(1.0 - band(e, 0.8, 99.0, px), joint(r.x - size.x * 0.5, size.x * 0.5, 0.9, px));
      hollow = vec3(0.6);
    } else {
      // croisée : dormant, meneau, petits bois et bas plein des portes-fenêtres
      float mid2 = abs(r.x - size.x * 0.5), rows = style == ${WALL.haussmann} && !ground ? size.y * 0.27 : size.y / 3.0;
      wood = max(1.0 - band(e, 1.1, 99.0, px), band(mid2, -0.9, 0.85, px));
      wood = max(wood, joint(r.y - 0.6, rows, 0.55, px));
      if (style == ${WALL.haussmann} && !ground) wood = max(wood, band(r.y, 0.0, 4.6, px));
      hollow = mix(vec3(0.68, 0.66, 0.6), vec3(0.42, 0.41, 0.38), step(0.7, hash(vec2(seed, 4.0)))) * (0.88 + 0.2 * mid);
      n += along * detail * 0.5 * sign(r.x - size.x * 0.5) * (band(mid2, 0.4, 0.9, px) - band(e, 0.7, 1.1, px));
    }
    if (wood < 1.0) {
      bool shop = style == ${WALL.vitrine};
      vec3 room = shop ? vec3(size, 55.0) : vec3(CELL, 46.0);
      float who = cell * 57.0 + seed * 13.0;
      vec2 rq = shop || pane ? r : vec2(q.x, clamp(q.y, 0.3, CELL.y - 0.3));
      if (pane && !shop) room = vec3(size, 30.0);
      vec4 inside = shop ? shopAt(rq, slope, room, who) : roomAt(rq, slope, room, who);
      float on = (shop ? step(0.25, fract(seed * 7.31)) : step(0.55, hash(vec2(who, 1.7)))) * uLit, day = 0.2 / (1.0 + dot(slope, slope) * 0.1);
      vec3 lampCol = mix(vec3(1.0, 0.5, 0.17), vec3(1.0, 0.68, 0.36), hash(vec2(who, 5.0)));
      if (shop) lampCol = vec3(1.0, 0.72, 0.42);
      else if (hash(vec2(who, 9.0)) > 0.9) lampCol = vec3(0.25, 0.42, 0.9); // une télé
      vec3 view = inside.rgb * day, light = inside.rgb * lampCol * inside.a * 3.2;
      if (!shop) {
        // rideaux : voilage, tentures ouvertes ou fenêtre nue, à deux doigts de la vitre
        float kind = hash(vec2(who, 2.3)), cx = r.x + slope.x * 1.6, gap = abs(cx - size.x * 0.5) / (size.x * 0.5),
          fold = mix(0.78 + 0.22 * sin(cx * 3.4 + 2.0 * sin(cx * 0.9)), 0.85, clamp(px / 0.8, 0.0, 1.0)), k = 0.0;
        vec3 cloth = vec3(0.68, 0.66, 0.6);
        if (kind < 0.38) k = 0.72;
        else if (kind < 0.75) { k = smoothstep(0.0, 0.1, gap - 0.5 - 0.25 * hash(vec2(who, 6.0))); cloth = mix(cloth, vec3(0.36, 0.24, 0.18), step(0.6, kind)); }
        view = mix(view, cloth * fold * 0.55, k);
        light = mix(light, cloth * lampCol * fold * 0.75, k);
      }
      // vitre : chaque carreau est posé un peu de travers, le reflet se brise d'une fenêtre à l'autre
      vec2 paneId = id * 3.0 + floor(vec2(r.x / size.x * 2.0, r.y / size.y * 3.0));
      vec3 gn = wallN + (along * (hash(paneId + seed) - 0.5) + vec3(0.0, hash(paneId.yx + seed) - 0.5, 0.0)) * 0.05;
      hollow = mix(view, hollow, wood);
      glow = light * on * (1.0 - wood);
      n = normalize(mix(gn, n, wood));
      rough = mix(0.06, rough, wood);
      glass = 1.0 - wood;
      sunK *= mix(0.35, 1.0, wood);
    }
    if (ground && style != ${WALL.bureaux}) {
      // barreaux
      float bar = joint(c.x, 2.4, 0.55, pw.x);
      hollow = mix(hollow, vec3(0.012), bar);
      glow *= 1.0 - bar;
      glass *= 1.0 - bar;
    }
  }
  wall = mix(wall, hollow, cover);
  fNormal = normalize(mix(normalize(fNormal), n, cover));
  fRough = mix(fRough, rough, cover);
  fSun = mix(1.0, sunK, cover);
  fAo *= mix(1.0, ao, cover);
  fGlass = glass * cover;
  fEmit = glow * cover;
}
fNormal = normalize(fNormal);
diffuseColor.rgb = wall;`;

// L'ombre portée dans l'ouverture ne concerne que le soleil, l'occlusion que la lumière du ciel. Dans une vitre,
// le bas du ciel est caché par l'immeuble d'en face.
const lightsBegin = T.ShaderChunk.lights_fragment_begin.replace(
    /RE_Direct\( directLight/g,
    'directLight.color *= fSun;\n\t\tRE_Direct( directLight',
  ),
  LIGHTS_END = `#include <lights_fragment_end>
reflectedLight.indirectDiffuse *= fAo;
if (fGlass > 0.0) {
  vec3 mirror = reflect(eye / dist, fNormal);
  float sky = smoothstep(fHorizon - 0.12, fHorizon + 0.12, mirror.y / max(length(mirror.xz), 0.05));
  // double vitrage : deux fois le reflet d'une surface simple
  reflectedLight.indirectSpecular *= mix(1.0, mix(0.5, 2.0, sky), fGlass);
} else reflectedLight.indirectSpecular *= fAo;`;

function facadeShader(shader) {
  Object.assign(shader.uniforms, surfaceUniforms, { uLit });
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      '#include <common>\nattribute vec3 wall;\nattribute vec4 look;\nvarying vec3 vWall;\nflat varying vec4 vLook;',
    )
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = wall;\nvLook = look;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <roughnessmap_pars_fragment>', `#include <roughnessmap_pars_fragment>\n${PARS}`)
    .replace('#include <color_fragment>', `#include <color_fragment>\n${COLOR}`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRough;')
    .replace(
      '#include <normal_fragment_maps>',
      'normal = normalize((viewMatrix * vec4(fNormal, 0.0)).xyz);\ntotalEmissiveRadiance += fEmit;',
    )
    .replace('#include <lights_fragment_begin>', lightsBegin)
    .replace('#include <lights_fragment_end>', LIGHTS_END);
}

/** Matériau des façades ; attributs attendus : wall, look et color (voir wallQuad dans facades.js). */
const facadeMat = patchShader(lit({ vertexColors: true }), 'facade', facadeShader);

/** Vrai si la vitrine de cette graine reste allumée la nuit (même calcul que `on` dans le shader). */
const shopLit = (seed) => (seed * 7.31) % 1 >= 0.25;

/** Fenêtres allumées : 0 le jour, 1 la nuit. */
const lightWindows = (k) => (uLit.value = k);

export { WALL, facadeMat, lightWindows, shopLit };
