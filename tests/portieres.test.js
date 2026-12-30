import { describe, expect, it } from 'vitest';
import { CAR_LOOKS, SHAPES } from '../src/entities/carLooks.js';
import { MODELS } from '../src/entities/vehicles.js';
import { carve } from '../src/render/three/carDoors.js';
import { FIXED, MOVE, MeshBuilder } from '../src/render/three/meshBuilder.js';
import { buildModel, doorOf } from '../src/render/three/vehicleModels.js';

const withDoor = Object.keys(MODELS).filter((k) => !MODELS[k].scooter && !MODELS[k].beton),
  without = Object.keys(MODELS).filter((k) => !withDoor.includes(k));
/** Sommets d'un maillage : position, mouvement et repères (ouvert ou fermé seulement). */
const verts = (mesh) =>
  Array.from({ length: mesh.count }, (_, v) => {
    const kind = mesh.move[v * 4 + 3];
    return {
      p: mesh.pos.slice(v * 3, v * 3 + 3),
      at: mesh.move.slice(v * 4, v * 4 + 3).map((c) => c / FIXED),
      kind: kind >= MOVE.shut ? kind - MOVE.shut : kind >= MOVE.open ? kind - MOVE.open : kind,
      open: kind >= MOVE.open && kind < MOVE.shut,
    };
  });
const isDoor = ({ kind }) => kind === MOVE.door || kind === MOVE.lift;
/** Aire des triangles visibles portière fermée, de chaque côté du véhicule. */
function areas(mesh) {
  const sum = { left: 0, right: 0 },
    at = (v) => mesh.pos.slice(v * 3, v * 3 + 3);
  for (let i = 0; i < mesh.idx.length; i += 3) {
    const kind = mesh.move[mesh.idx[i] * 4 + 3];
    if (![MOVE.body, MOVE.door, MOVE.lift, MOVE.shut].includes(kind)) continue;
    const [a, b, c] = [0, 1, 2].map((k) => at(mesh.idx[i + k])),
      u = b.map((v, k) => v - a[k]),
      w = c.map((v, k) => v - a[k]),
      n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    sum[a[2] + b[2] + c[2] > 0 ? 'right' : 'left'] += Math.hypot(...n) / 2;
  }
  return sum;
}

describe('portière du conducteur', () => {
  it('une découpe garde la surface et range chaque morceau du bon côté', () => {
    const mesh = new MeshBuilder();
    mesh.face([[0, 0, -1], [0, 10, -1], [10, 10, -1], [10, 0, -1]]); // prettier-ignore
    const before = areas(mesh).left,
      edges = carve(mesh, 0, mesh.idx.length, (x, y) => Math.hypot(x - 10, y) - 4, [0, 65, 0, MOVE.door]);
    expect(areas(mesh).left).toBeCloseTo(before, 6);
    expect(edges.length).toBeGreaterThan(0);
    const door = verts(mesh).filter(isDoor);
    expect(door.length).toBeGreaterThan(2);
    for (const { p } of door) expect(Math.hypot(p[0] - 10, p[1])).toBeLessThan(4.01);
  });

  it.each(withDoor)('%s : une pièce mobile du bon côté, dans son gabarit', (model) => {
    const m = MODELS[model],
      { side, hinge, kind } = doorOf(model, m);
    for (const lod of [0, 1]) {
      const { solid, glass } = buildModel(model, m, lod),
        door = verts(solid).filter(isDoor);
      expect(door.length).toBeGreaterThan(20);
      for (const { p, at } of door) {
        expect(p[2] * side).toBeGreaterThan(0);
        expect(Math.abs(p[2])).toBeLessThan(m.w / 2 + 5);
        expect(Math.abs(p[0])).toBeLessThan(m.l / 2);
        expect(p[1]).toBeGreaterThan(2);
        expect(Math.abs(p[0] - hinge[0])).toBeLessThan(24);
        // un bus a un axe par vantail
        if (kind !== 'fold') expect(Math.abs(at[0] - hinge[0])).toBeLessThan(0.1);
      }
      if (!m.army && kind !== 'fold') expect(verts(glass).some(isDoor)).toBe(true);
      expect(verts(solid).some((v) => v.open)).toBe(true);
    }
    expect(verts(buildModel(model, m, 2).solid).some(isDoor)).toBe(false);
  });

  it.each(['clio', 'espace', 'lambo', 'kangoo'])(
    '%s : fermée, elle ne change pas la carrosserie',
    (model) => {
      const { left, right } = areas(buildModel(model, MODELS[model], 0).solid);
      // volant à gauche, rien d'autre
      expect(left).toBeGreaterThan(right - 2);
      expect(left).toBeLessThan(right + 45);
    },
  );

  it.each(withDoor)('%s : doorOf donne des points cohérents', (model) => {
    const m = MODELS[model],
      { hinge, handle, seat, sill, side, kind } = doorOf(model, m);
    expect(side).toBe(model === 'bus' ? 1 : -1);
    expect(kind).toBe({ lambo: 'up', bus: 'fold' }[model] || 'swing');
    for (const p of [hinge, handle]) expect(p[2] * side).toBeGreaterThan(0);
    expect(seat[2]).toBeLessThan(0);
    expect(Math.abs(seat[2])).toBeLessThan(m.w / 2 - 4);
    if (model !== 'leclerc') {
      expect(handle[0]).toBeLessThan(hinge[0]);
      expect(Math.abs(handle[2])).toBeGreaterThan(m.w / 2 - 4);
      expect(handle[1]).toBeGreaterThan(sill);
      expect(sill).toBeLessThan(seat[1]);
    }
    // le bassin tombe dans le conducteur dessiné, sous sa tête
    const driver = verts(buildModel(model, m, 0).solid).filter((v) => v.kind === MOVE.driver && !v.open);
    if (m.army) return;
    const range = (k) => [Math.min(...driver.map(({ p }) => p[k])), Math.max(...driver.map(({ p }) => p[k]))];
    for (const k of [0, 1, 2]) {
      const [lo, hi] = range(k);
      expect(seat[k]).toBeGreaterThan(lo);
      expect(seat[k]).toBeLessThan(hi);
    }
    expect(range(1)[1] - seat[1]).toBeGreaterThan(4);
  });

  it.each(without)('%s : pas de portière', (model) => {
    expect(doorOf(model, MODELS[model]).kind).toBe('none');
    expect(verts(buildModel(model, MODELS[model], 0).solid).some(isDoor)).toBe(false);
  });

  it('les silhouettes lues par la simulation ne bougent pas', () => {
    const heights = Object.fromEntries(
      Object.entries(SHAPES).map(([k, { belt, nose, tail, roof }]) => [k, [belt, nose, tail, roof].join()]),
    );
    expect(heights).toEqual({
      hatch: '10,7.5,11,17.5',
      sedan: '10,7.5,11,16.5',
      wagon: '10,7.5,15,16.5',
      suv: '12.5,10,14,20.5',
      mpv: '10,8,17,21',
      coupe: '7,5.5,7.5,13',
      mid: '7,4.5,8,12.5',
    });
    expect(CAR_LOOKS.lambo.roof).toBe(11.5);
  });
});
