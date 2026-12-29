// Arbres des rues, des places et des quais.
import * as T from 'three';
import { mat, scene } from './engine.js';
import { lit } from './materials.js';
import { nearOnly } from './nearOnly.js';

/** trees : [x, y, taille, altitude du pied (0), hauteur du tronc (16)] */
function buildTrees(trees) {
  const M4 = new T.Matrix4(),
    Q = new T.Quaternion(),
    Sv = new T.Vector3(),
    Pv = new T.Vector3(),
    Cc = new T.Color();
  const trunk = new T.InstancedMesh(
    new T.CylinderGeometry(1.6, 2.2, 16, 6).translate(0, 8, 0),
    mat('#6b4a2e'),
    trees.length,
  );
  const crown = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), lit({ color: 0xffffff }), trees.length);
  trees.forEach((t, i) => {
    const base = t[3] || 0,
      tall = t[4] || 16;
    M4.makeScale(1, tall / 16, 1).setPosition(t[0], base, t[1]);
    trunk.setMatrixAt(i, M4);
    const r = t[2] * 1.15;
    Pv.set(t[0], base + tall - 1 + r * 0.75, t[1]);
    Sv.set(r, r * 0.85, r);
    M4.compose(Pv, Q, Sv);
    crown.setMatrixAt(i, M4);
    Cc.setHSL(0.27 + Math.random() * 0.06, 0.45, 0.3 + Math.random() * 0.1);
    crown.setColorAt(i, Cc);
  });
  trunk.castShadow = true;
  crown.receiveShadow = true;
  // ombre des feuillages : une copie à 20 faces, vue du seul soleil (calque 1, comme le décor fusionné) et
  // limitée aux arbres proches, la caméra d'ombre ne couvrant que 750 unités autour du joueur
  const crownShadow = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshBasicMaterial(),
    trees.length,
  );
  crownShadow.instanceMatrix.array.set(crown.instanceMatrix.array);
  crownShadow.castShadow = true;
  crownShadow.layers.set(1);
  scene.add(trunk, crown, crownShadow);
  nearOnly(crownShadow, 1500);
  for (const m of [trunk, crown]) nearOnly(m);
}

export { buildTrees };
