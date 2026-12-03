// « Vue au travers » : les murs situés entre la caméra et le joueur deviennent ajourés (trame de pixels),
// directement dans le shader. Ça marche sur la ville fusionnée (un seul maillage pour plusieurs immeubles),
// là où l'ancienne méthode rendait transparent un immeuble entier. Les ombres ne sont pas touchées.
import * as T from 'three';

const uniforms = {
  uFadeA: { value: new T.Vector3() }, // caméra
  uFadeB: { value: new T.Vector3() }, // joueur
  uFadeR: { value: 0 }, // rayon de la zone ajourée (0 = désactivé)
};

/** Ajoute l'effet à un matériau de la ville (une seule fois par matériau). */
function seeThrough(material) {
  if (!material || material.userData.seeThrough) return;
  material.userData.seeThrough = true;
  material.customProgramCacheKey = () => 'see-through';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFadePos;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvFadePos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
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
  };
  material.needsUpdate = true;
}

/** Met à jour la zone ajourée (à chaque frame) ; radius = 0 pour la désactiver. */
function setSeeThrough(cameraPos, target, radius) {
  uniforms.uFadeA.value.copy(cameraPos);
  uniforms.uFadeB.value.copy(target);
  uniforms.uFadeR.value = radius;
}

export { seeThrough, setSeeThrough };
