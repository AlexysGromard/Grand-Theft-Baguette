// Rendu instancié : toutes les pièces de même forme et de même matériau (carrosseries, jambes, roues...)
// sont dessinées en un seul appel GPU, quel que soit le nombre de voitures et de piétons.
// Chaque frame : begin() -> push(matrice, couleur) pour chaque pièce visible -> end().
import * as T from 'three';
import { scene } from './engine.js';

class InstancePool {
  constructor(geometry, material, max, { shadow = true } = {}) {
    this.max = max;
    this.n = 0;
    this.mesh = new T.InstancedMesh(geometry, material, max);
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    this.mesh.count = 0;
    // on fait le tri visible/invisible nous-mêmes, objet par objet : pas de culling global
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    scene.add(this.mesh);
  }
  begin() {
    this.n = 0;
  }
  push(matrix, color) {
    if (this.n >= this.max) return; // réserve pleine : la pièce n'est pas dessinée (pas de plantage)
    this.mesh.setMatrixAt(this.n, matrix);
    this.mesh.setColorAt(this.n, color);
    this.n++;
  }
  end() {
    const { instanceMatrix, instanceColor } = this.mesh;
    this.mesh.count = this.n;
    if (!this.n) return;
    // on n'envoie au GPU que la partie utilisée de la réserve (pas les 4 096 emplacements à chaque image)
    instanceMatrix.clearUpdateRanges();
    instanceMatrix.addUpdateRange(0, this.n * 16);
    instanceMatrix.needsUpdate = true;
    instanceColor.clearUpdateRanges();
    instanceColor.addUpdateRange(0, this.n * 3);
    instanceColor.needsUpdate = true;
  }
}

// Formes de base, de taille 1 : la taille réelle de chaque pièce est dans sa matrice (échelle).
const UNIT_BOX = new T.BoxGeometry(1, 1, 1),
  UNIT_CYL = new T.CylinderGeometry(1, 1, 1, 12),
  UNIT_SPHERE = new T.SphereGeometry(1, 10, 8);

/** Couleurs partagées (une instance de THREE.Color par valeur). */
const colorCache = new Map();
function color(c) {
  let col = colorCache.get(c);
  if (!col) colorCache.set(c, (col = new T.Color(c)));
  return col;
}

export { InstancePool, UNIT_BOX, UNIT_CYL, UNIT_SPHERE, color };
