import { describe, expect, it } from 'vitest';
import { Matrix4 } from 'three';
import { carTop } from '../src/entities/carLooks.js';
import { MODELS } from '../src/entities/vehicles.js';
import { EMIT, MOVE, MeshBuilder, matter } from '../src/render/three/meshBuilder.js';
import { Panel } from '../src/render/three/panels.js';
import { buildModel } from '../src/render/three/vehicleModels.js';

const point = (mesh, i) => mesh.pos.slice(i * 3, i * 3 + 3);
const sub = (a, b) => a.map((v, k) => v - b[k]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a.reduce((s, v, k) => s + v * b[k], 0);
/** Part des triangles dont le sens contredit la normale de leurs sommets : ils seraient invisibles. */
function flipped(mesh) {
  let bad = 0;
  for (let i = 0; i < mesh.idx.length; i += 3) {
    const [a, b, c] = mesh.idx.slice(i, i + 3),
      n = cross(sub(point(mesh, b), point(mesh, a)), sub(point(mesh, c), point(mesh, a)));
    if (dot(n, mesh.nor.slice(a * 3, a * 3 + 3)) < -1e-6) bad++;
  }
  return bad / mesh.triangles;
}

describe('fabrique de géométries', () => {
  const shapes = {
    box: (m) => m.box(1, 2, 3, 4, 5, 6, 0.5),
    lathe: (m) => m.lathe(0, 0, 0, [[2, -1], [2, 1], [0, 1.2]], 12), // prettier-ignore
    tube: (m) => m.tube([[0, 0, 0], [4, 1, 0], [6, 5, 2]], 0.5, 8), // prettier-ignore
    ball: (m) => m.ball(0, 0, 0, 1, 2, 3, 12),
    pod: (m) => m.pod([[-3, 0, 1, 1], [0, 0, 2, 2], [3, 0, 1, 1]]), // prettier-ignore
    prism: (m) => m.prism([[0, 0], [4, 0], [3, 2], [0, 2]], -1, 1), // prettier-ignore
  };
  it.each(Object.keys(shapes))('%s : toutes les faces sont tournées vers le dehors', (name) => {
    const mesh = new MeshBuilder();
    shapes[name](mesh);
    expect(mesh.triangles).toBeGreaterThan(4);
    expect(flipped(mesh)).toBe(0);
  });
  it("un repère retourné garde les faces à l'endroit", () => {
    const mesh = new MeshBuilder();
    mesh.within(new Matrix4().makeScale(-1, 1, 1), () => mesh.box(3, 0, 0, 2, 2, 2));
    expect(flipped(mesh)).toBe(0);
  });
  it('la copie en miroir échange les clignotants et les centres de roue', () => {
    const mesh = new MeshBuilder();
    mesh.moving(1, 2, 3, MOVE.front, () =>
      mesh.box(0, 0, 3, 1, 1, 1, 0, matter('#ffffff', 1, 0, 0, 0, EMIT.sigR)),
    );
    const half = mesh.count;
    mesh.mirror({ v: 0, i: 0 });
    expect(mesh.tint[half * 4 + 3]).toBe(EMIT.sigL);
    expect(mesh.move[half * 4 + 2]).toBe(-mesh.move[2]);
    expect(flipped(mesh)).toBe(0);
  });
  it('une découpe suit sa courbe et laisse le reste intact', () => {
    const line = Array.from({ length: 33 }, (_, i) => i / 32),
      panel = new Panel((s, t) => ({ x: s * 8, y: t * 8, z: 0 }), line, line),
      mesh = new MeshBuilder();
    panel.build(mesh, matter('#ffffff'), [{ f: (p) => Math.hypot(p.x - 4, p.y - 4) - 2.3, mat: null }]);
    let area = 0;
    for (let i = 0; i < mesh.idx.length; i += 3) {
      const [a, b, c] = mesh.idx.slice(i, i + 3).map((v) => point(mesh, v));
      area += Math.hypot(...cross(sub(b, a), sub(c, a))) / 2;
    }
    expect(area).toBeCloseTo(64 - Math.PI * 2.3 ** 2, 0);
  });
});

describe('véhicules', () => {
  const LIMITS = [16000, 9500, 2700]; // triangles, du plus près au plus loin
  it.each(Object.keys(MODELS))('%s : gabarit de la simulation, feux et budget de triangles', (model) => {
    const m = MODELS[model],
      builds = [0, 1, 2].map((lod) => buildModel(model, m, lod));
    builds.forEach(({ solid, glass }, lod) => {
      for (const list of [solid.pos, solid.nor, glass.pos, glass.nor])
        expect(list.every(Number.isFinite)).toBe(true);
      expect(solid.triangles).toBeLessThan(LIMITS[lod]);
      expect(flipped(solid)).toBeLessThan(0.02);
    });
    const { pos, tint } = builds[0].solid,
      along = (k) => pos.filter((_, i) => i % 3 === k),
      reach = (k) => along(k).reduce((a, v) => Math.max(a, Math.abs(v)), 0),
      top = carTop({ model, m });
    // la caisse remplit la place que lui donne la simulation (canon, rétroviseurs et antennes dépassent)
    expect(reach(0)).toBeGreaterThan(m.l / 2 - 2);
    expect(reach(0)).toBeLessThan(model === 'leclerc' ? m.l : m.l / 2 + 4);
    expect(reach(2)).toBeLessThan(m.w / 2 + 5);
    if (!m.scooter) {
      const roof = pos.filter((_, i) => i % 3 === 1).sort((a, b) => a - b)[
        Math.floor((pos.length / 3) * 0.985)
      ];
      expect(roof).toBeGreaterThan(top - 4);
      expect(along(1).filter((y) => y > top + 1).length / (pos.length / 3)).toBeLessThan(0.12);
    }
    const lamps = new Set(tint.filter((_, i) => i % 4 === 3));
    if (!m.beton) expect([EMIT.head, EMIT.tail].every((e) => lamps.has(e))).toBe(true);
    if (!m.beton && !m.army && m.moto !== 'velo')
      expect([EMIT.sigL, EMIT.sigR].every((e) => lamps.has(e))).toBe(true);
    if (m.police) expect(lamps.has(EMIT.blue)).toBe(true);
  });
});
