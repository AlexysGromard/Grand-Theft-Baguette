// « Vue au travers » : les murs situés entre la caméra et le joueur deviennent ajourés (trame de pixels),
// directement dans le shader. Ça marche sur la ville fusionnée (un seul maillage pour plusieurs immeubles),
// là où l'ancienne méthode rendait transparent un immeuble entier. Les ombres ne sont pas touchées.
// Un shader qui efface des pixels empêche le GPU d'écarter d'avance ceux qui sont cachés (2 à 3 ms par image) :
// les murs gardent donc leur matériau plein tant que rien ne cache le joueur. Ce qui dépasse des façades (stores,
// balcons) couvre peu de pixels et n'est pas dans les boîtes de collision de la caméra : il reste toujours ajourable.
import * as T from 'three';
import { cloneMaterial, patchShader } from './materials.js';

const uniforms = {
  uFadeA: { value: new T.Vector3() }, // caméra
  uFadeB: { value: new T.Vector3() }, // joueur
  uFadeR: { value: 0 }, // rayon de la zone ajourée (0 = désactivé)
};

/** Ajoute l'effet à un matériau de la ville (une seule fois par matériau) ; wall : grande surface, voir plus haut. */
function seeThrough(material, wall = false) {
  if (!material) return;
  material.userData.wall ||= wall;
  patchShader(material, 'see-through', (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFadePos;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vec4 fadeAt = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
fadeAt = instanceMatrix * fadeAt;
#endif
vFadePos = (modelMatrix * fadeAt).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vFadePos;\nuniform vec3 uFadeA;\nuniform vec3 uFadeB;\nuniform float uFadeR;',
      )
      .replace(
        'void main() {',
        `void main() {
  if (uFadeR > 0.0) {
    vec3 ab = uFadeB - uFadeA;
    float t = clamp(dot(vFadePos - uFadeA, ab) / max(dot(ab, ab), 1.0), 0.0, 1.0);
    float d = length(vFadePos - (uFadeA + ab * t));
    if (t < 0.97 && d < uFadeR) {
      // trame : on garde 1 pixel sur 4 au cœur de la zone, 1 sur 2 sur le bord (transition douce)
      vec2 c = mod(floor(gl_FragCoord.xy), 2.0);
      bool keep = d > uFadeR * 0.75 ? (c.x + c.y == 1.0) : (c.x + c.y == 0.0);
      if (!keep) discard;
    }
  }`,
      );
  });
}

// maillages qui changent de matériau : { mesh, faded, solid }
const walls = [];
let on = true,
  warmUp = 2; // images d'abord ajourées : les deux versions sont compilées dès l'écran titre
/** Déclare un maillage de murs, une fois la ville fusionnée ; sans effet si son matériau n'est pas ajourable. */
function watchWalls(mesh) {
  const faded = mesh.material;
  if (!faded.userData.wall) return;
  walls.push({ mesh, faded, solid: cloneMaterial(faded, (p) => p.name !== 'see-through') });
}

/** À appeler quand un réglage change les shaders : une des deux versions n'est pas dans la scène. */
function refreshWalls() {
  for (const { faded, solid } of walls) faded.needsUpdate = solid.needsUpdate = true;
}

/** Met à jour la zone ajourée (à chaque frame) ; radius = 0 pour la désactiver, hidden : un mur cache le joueur. */
function setSeeThrough(cameraPos, target, radius, hidden = radius > 0) {
  hidden ||= warmUp-- > 0;
  if (hidden !== on) {
    on = hidden;
    for (const w of walls) w.mesh.material = on ? w.faded : w.solid;
  }
  uniforms.uFadeA.value.copy(cameraPos);
  uniforms.uFadeB.value.copy(target);
  uniforms.uFadeR.value = radius;
}

export { refreshWalls, seeThrough, setSeeThrough, watchWalls };
