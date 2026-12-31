import { describe, expect, it } from 'vitest';

describe('ordre de chargement', () => {
  it('commencer par les lieux à visiter ne boucle pas sur eux avant qu’ils existent', async () => {
    await expect(import('../src/systems/venues.js')).resolves.toBeDefined();
  });
});
