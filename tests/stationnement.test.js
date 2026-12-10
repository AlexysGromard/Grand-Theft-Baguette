// Voitures garées au lancement de la ville (#153) : jamais là où une voiture n'a rien à faire.
import { describe, expect, it } from 'vitest';
import { S } from '../src/core/state.js';
import { respawnWorld } from '../src/game/update.js';
import { blocks, insideSolid } from '../src/world/city.js';
import { pedestrianAt } from '../src/world/roads.js';
import { bridgeAt } from '../src/world/seine.js';

respawnWorld();
const parked = S.cars.filter((c) => c.parked);

describe('voitures garées', () => {
  it('ni dans un mur, ni dans une rue piétonne, ni sur un pont', () => {
    for (const c of parked) {
      const at = `${c.model} en ${Math.round(c.x)}, ${Math.round(c.y)}`;
      expect(insideSolid(c.x, c.y), at).toBe(false);
      expect(pedestrianAt(c.x, c.y), at).toBeFalsy();
      expect(bridgeAt(c.x, c.y), at).toBeFalsy();
    }
  });

  it('les places du centre commercial accueillent des voitures, pas des bus ni des camions', () => {
    const spots = new Set(
      blocks
        .flat()
        .filter((b) => b.type === 'mall')
        .flatMap((b) => (b.parking || []).map(([x, y]) => `${x},${y}`)),
    );
    const inLot = parked.filter((c) => spots.has(`${c.x},${c.y}`));
    expect(inLot.length).toBeGreaterThan(0);
    for (const c of inLot) expect(!!c.m.tier || c.m.cat === 'moto', c.model).toBe(true);
  });
});
