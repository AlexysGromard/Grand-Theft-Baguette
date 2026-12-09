import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { Accounts, MAX_KEYS, normalizeCode } from '../server/accounts.js';
import { Tries } from '../server/tries.js';
import { applyProgress, progressOf, readProgress } from '../src/game/progress.js';
import { makePlayer } from '../src/core/state.js';
import { ORIGIN } from '../src/world/layout.js';

describe('comptes en ligne (#137)', () => {
  it('crée un compte, le rouvre avec la clé du navigateur, et seulement avec elle', () => {
    const db = new Accounts(':memory:');
    const { account, key } = db.create('Zoé');
    expect(account.name).toBe('Zoé');
    expect(key).toMatch(/^[\w-]{43}$/);
    expect(db.byKey(key).id).toBe(account.id);
    expect(db.byKey('x'.repeat(43))).toBe(null);
    expect(db.byKey(42)).toBe(null);
    // la base ne garde pas la clé elle-même
    const stored = db.db.prepare('SELECT hash FROM keys').all();
    expect(stored.some((r) => r.hash.includes(key))).toBe(false);
  });

  it('réserve les pseudos, sans tenir compte des majuscules', () => {
    const db = new Accounts(':memory:');
    db.create('Zoé');
    expect(db.create('zoé').account.name).toBe('zoé 2');
    expect(db.create('ZOÉ').account.name).toBe('ZOÉ 3');
  });

  it('garde la progression et oublie les navigateurs les plus anciens', () => {
    const db = new Accounts(':memory:');
    const { account, key } = db.create('Zoé', 1);
    db.save(account.id, { money: 1234 });
    expect(db.progress(account.id)).toEqual({ money: 1234 });
    const keys = Array.from({ length: MAX_KEYS }, (_, i) => db.addKey(account.id, 10 + i));
    expect(db.byKey(key)).toBe(null); // la plus ancienne est partie
    expect(db.byKey(keys.at(-1)).id).toBe(account.id);
  });

  it('ouvre un compte avec son code de récupération, écrit comme on veut', () => {
    const db = new Accounts(':memory:');
    const { account } = db.create('Zoé');
    expect(db.hasCode(account.id)).toBe(false);
    const code = db.newCode(account.id);
    expect(db.hasCode(account.id)).toBe(true);
    expect(code).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/);
    expect(db.byCode(code).id).toBe(account.id);
    expect(db.byCode(code.toLowerCase().replace(/-/g, ' ')).id).toBe(account.id);
    expect(db.byCode('0000-0000-0000-0000')).toBe(null);
    // un nouveau code annule l'ancien
    db.newCode(account.id);
    expect(db.byCode(code)).toBe(null);
    expect(normalizeCode('oooo-iiii-llll-0000')).toBe('0000111111110000');
    expect(normalizeCode('trop court')).toBe(null);
  });

  it('supprime un compte avec ses clés et ses passkeys, et les comptes abandonnés', () => {
    const db = new Accounts(':memory:');
    const { account, key } = db.create('Zoé', 1000);
    db.addPasskey(account.id, { id: 'cred', publicKey: new Uint8Array([1, 2]), counter: 0, transports: [] });
    expect(db.passkey('cred').account).toBe(account.id);
    db.remove(account.id);
    expect(db.byKey(key)).toBe(null);
    expect(db.passkey('cred')).toBe(null);
    db.create('Vieux', 0);
    db.create('Récent', 5000);
    expect(db.purge(1000, 5000)).toBe(1);
  });
});

describe('progression gardée par le serveur (#137)', () => {
  it("se relit à l'identique sur un nouveau joueur", () => {
    const a = makePlayer(2000 + ORIGIN, 2000 + ORIGIN);
    Object.assign(a, { money: 4321.5, bank: 100, permis: 7, wanted: 3, jobs: 2 });
    a.owned.pistol = true;
    a.objs = new Set(['vol']);
    const saved = JSON.parse(JSON.stringify(progressOf(a)));
    const b = makePlayer();
    applyProgress(b, readProgress(saved));
    expect([b.money, b.bank, b.permis, b.wanted, b.jobs]).toEqual([4321.5, 100, 7, 3, 2]);
    expect(b.owned.pistol).toBe(true);
    expect([...b.objs]).toEqual(['vol']);
    expect([b.x, b.y]).toEqual([2000 + ORIGIN, 2000 + ORIGIN]);
  });

  it('borne une progression trafiquée', () => {
    const d = readProgress({ v: 1, map: 2, money: 1e15, wanted: 99, permis: -4, objectives: ['inconnu'] });
    expect(d.money).toBe(1e9);
    expect(d.wanted).toBe(5);
    expect(d.permis).toBe(0);
    expect(d.objectives).toEqual([]);
    expect(readProgress('pas un objet')).toBe(null);
  });
});

describe('frein contre les essais à la chaîne', () => {
  it('limite chaque IP, puis tout le monde, et oublie après le délai', () => {
    const t = new Tries(2, 3, 1000);
    expect([t.allow('a', 0), t.allow('a', 1), t.allow('a', 2)]).toEqual([true, true, false]);
    expect([t.allow('b', 3), t.allow('c', 4)]).toEqual([true, false]);
    expect(t.allow('a', 1001)).toBe(true);
  });
});

describe('base créée par la v0.12.0', () => {
  it('ajoute les détails des passkeys sans rien perdre', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'gtb-')), 'old.db');
    const old = new DatabaseSync(file);
    old.exec(`
      CREATE TABLE accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, progress TEXT,
        recovery TEXT UNIQUE, created INTEGER NOT NULL, seen INTEGER NOT NULL);
      CREATE TABLE passkeys (id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        pubkey BLOB NOT NULL, counter INTEGER NOT NULL, transports TEXT NOT NULL, created INTEGER NOT NULL);
      INSERT INTO accounts VALUES ('a', 'Zoé', NULL, NULL, 1, 1);
      INSERT INTO passkeys VALUES ('pk1', 'a', x'01', 0, '["internal"]', 5);
    `);
    old.close();
    const db = new Accounts(file);
    expect(db.passkeysOf('a')).toEqual([
      { id: 'pk1', transports: ['internal'], aaguid: null, synced: null, created: 5, used: null },
    ]);
    db.addPasskey(
      'a',
      { id: 'pk2', publicKey: new Uint8Array([2]), counter: 0, aaguid: 'x', synced: true },
      9,
    );
    db.usePasskey('pk2', 3, 12);
    expect(db.passkeysOf('a')[1]).toMatchObject({ aaguid: 'x', synced: true, created: 9, used: 12 });
    expect(db.passkey('pk2').counter).toBe(3);
    db.close();
  });
});
