// Outils de matériaux, sans DOM (testables) : retouches de shader cumulables et comparaison de deux matériaux.
import * as T from 'three';
import { lampLight } from './lampLight.js';

/** Matériau éclairé par défaut : mat et non métallique, comme la pierre, le bois ou le tissu, et éclairé par les réverbères. */
const lit = (params) =>
  patchShader(new T.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...params }), 'lamps', lampLight);

/** Source de lumière : `k` fois plus claire qu'une feuille blanche, pour rester vive après le tone mapping. */
const glowing = (color, k) => new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k) });

/**
 * Ajoute une retouche de shader à un matériau, une seule fois par nom. Les retouches se cumulent (façade qui
 * devient ajourée devant le joueur, par exemple). Deux matériaux qui portent les mêmes noms partagent leur
 * programme : `edit` ne doit donc dépendre que de `name`, et ses valeurs propres passer par des uniforms partagés.
 */
function patchShader(material, name, edit) {
  const list = (material.userData.patches ??= []);
  if (list.some((p) => p.name === name)) return material;
  list.push({ name, edit });
  material.onBeforeCompile = (shader, renderer) => {
    for (const p of list) p.edit(shader, renderer);
  };
  material.customProgramCacheKey = () => list.map((p) => p.name).join('+');
  material.needsUpdate = true;
  return material;
}

/**
 * Copie d'un matériau avec ses retouches (clone() les perd : userData passe par du JSON). `keep` choisit celles
 * qu'on garde. La copie partage la couleur de l'émission : ce qui s'allume la nuit s'allume dans les deux.
 */
function cloneMaterial(m, keep = () => true) {
  const patches = m.userData.patches || [],
    c = m.clone();
  delete c.userData.patches;
  if (m.emissive) c.emissive = m.emissive;
  for (const p of patches) if (keep(p)) patchShader(c, p.name, p.edit);
  return c;
}

/** Vrai si le shader est celui de three.js, ou s'il n'a été retouché que par patchShader. */
const knownShader = (m) => !!m.userData.patches || m.onBeforeCompile === T.Material.prototype.onBeforeCompile;

const SKIP = new Set(['uuid', 'name', 'userData', 'version', 'onBeforeCompile', 'customProgramCacheKey']);
/**
 * Clé d'un matériau : identique seulement si deux matériaux donnent le même rendu. On compare toutes leurs
 * propriétés, sans liste à tenir à jour : une oubliée (rugosité, relief...) ferait fusionner deux matières
 * différentes.
 */
function materialKey(m) {
  if (!knownShader(m)) return m.uuid;
  const out = [];
  for (const k of Object.keys(m).sort()) {
    const v = m[k];
    if (SKIP.has(k) || k.startsWith('_') || v === null || v === undefined || typeof v === 'function')
      continue;
    if (v.isTexture) out.push(k + ':' + v.uuid);
    else if (v.toArray) out.push(k + ':' + v.toArray());
    else if (typeof v === 'object') out.push(k + ':' + JSON.stringify(v));
    else out.push(k + ':' + v);
  }
  return out.join('|') + '|' + (m.userData.patches || []).map((p) => p.name).join('+');
}

export { cloneMaterial, glowing, knownShader, lit, materialKey, patchShader };
