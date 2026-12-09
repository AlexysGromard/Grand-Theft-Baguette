import { describe, expect, it } from 'vitest';
import { Calls, REFUSED_MS, RING_MS } from '../server/calls.js';
import { readVoice } from '../src/net/protocol.js';

const here = () => true;

describe('appels audio entre joueurs (#125)', () => {
  it("sonne chez l'autre, se décroche, puis transmet la voix dans les deux sens", () => {
    const c = new Calls();
    expect(c.ring('a', 'b', 'Alice', 0, here)).toEqual([
      { to: 'b', m: { id: 'a', op: 'ring', from: 'Alice' } },
    ]);
    expect(c.peerOf('a')).toBe(null); // pas de voix avant de décrocher
    expect(c.accept('a')).toEqual([]); // l'appelant ne décroche pas son propre appel
    expect(c.accept('b')).toEqual([{ to: 'a', m: { id: 'b', op: 'accept' } }]);
    expect(c.peerOf('a')).toBe('b');
    expect(c.peerOf('b')).toBe('a');
    expect(c.end('b')).toEqual([{ to: 'a', m: { id: 'b', op: 'end' } }]);
    expect(c.peerOf('a')).toBe(null);
    expect(c.end('a')).toEqual([]);
  });

  it('refuse les appels impossibles', () => {
    const c = new Calls();
    expect(c.ring('a', 'a', 'Alice', 0, here)).toEqual([]);
    expect(c.ring('a', 'x', 'Alice', 0, () => false)).toEqual([{ to: 'a', m: { id: 'x', op: 'gone' } }]);
    c.ring('a', 'b', 'Alice', 0, here);
    expect(c.ring('c', 'b', 'Chloé', 0, here)).toEqual([{ to: 'c', m: { id: 'b', op: 'busy' } }]);
    expect(c.ring('a', 'c', 'Alice', 0, here)).toEqual([]); // déjà en appel
    expect(c.peerOf('c')).toBe(null);
  });

  it("s'arrête tout seul quand personne ne répond", () => {
    const c = new Calls();
    c.ring('a', 'b', 'Alice', 0, here);
    expect(c.tick(RING_MS - 1)).toEqual([]);
    expect(c.tick(RING_MS + 1)).toEqual([
      { to: 'b', m: { id: 'a', op: 'end' } },
      { to: 'a', m: { id: 'b', op: 'missed' } },
    ]);
    expect(c.of.size).toBe(0);
    // un appel décroché ne s'arrête pas avec le temps
    c.ring('a', 'b', 'Alice', 0, here);
    c.accept('b');
    expect(c.tick(10 * RING_MS)).toEqual([]);
  });

  it("n'accepte que des paquets de voix raisonnables", () => {
    const p = new Uint8Array(60);
    expect(readVoice([p, p, p])).toEqual([p, p, p]);
    expect(readVoice([])).toBe(null);
    expect(readVoice(p)).toBe(null);
    expect(readVoice([new Uint8Array(0)])).toBe(null);
    expect(readVoice([new Uint8Array(401)])).toBe(null);
    expect(readVoice(Array(7).fill(p))).toBe(null);
    expect(readVoice(['texte'])).toBe(null);
  });
});

describe('appel refusé (#125)', () => {
  it('empêche de rappeler aussitôt la personne qui a refusé, pas les autres', () => {
    const c = new Calls();
    c.ring('a', 'b', 'Alice', 0, () => true);
    c.end('b', 'end', 1000); // Bob refuse
    expect(c.ring('a', 'b', 'Alice', 2000, () => true)).toEqual([{ to: 'a', m: { id: 'b', op: 'busy' } }]);
    expect(c.ring('b', 'a', 'Bob', 2000, () => true)[0].m.op).toBe('ring'); // Bob peut rappeler Alice
    c.end('b', 'end', 2000); // Bob raccroche son propre appel : pas de refus noté contre lui
    expect(c.ring('a', 'b', 'Alice', 1000 + REFUSED_MS + 1, () => true)[0].m.op).toBe('ring');
  });
});
