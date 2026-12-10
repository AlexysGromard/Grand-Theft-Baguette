// Comptes des joueurs en ligne, dans une base SQLite (node:sqlite, intégré à Node 24). Pas de mot de passe :
// un compte s'ouvre avec la clé gardée par le navigateur, une passkey ou un code de récupération. La base ne
// contient que des empreintes des clés et des codes : volée, elle ne permet d'ouvrir aucun compte.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { uniqueName } from '../src/net/protocol.js';

const MAX_KEYS = 10; // navigateurs retenus par compte : au-delà, le plus ancien est oublié
const MAX_PASSKEYS = 10;
// code de récupération : 16 caractères en base 32 de Crockford (80 bits), sans lettres qu'on confond
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LEN = 16;

const sha = (s) => createHash('sha256').update(s).digest('hex');
const newKey = () => randomBytes(32).toString('base64url');

/** Code saisi par un joueur, ramené à sa forme canonique (O lu comme 0, I et L comme 1), ou null. */
function normalizeCode(raw) {
  if (typeof raw !== 'string' || raw.length > 40) return null;
  const c = raw.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return c.length === CODE_LEN && [...c].every((ch) => CODE_ALPHABET.includes(ch)) ? c : null;
}
function newCode() {
  const b = randomBytes(CODE_LEN);
  const c = [...b].map((v) => CODE_ALPHABET[v % 32]).join('');
  return c.match(/.{4}/g).join('-');
}

class Accounts {
  constructor(file) {
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        progress TEXT,
        recovery TEXT UNIQUE,
        created INTEGER NOT NULL,
        seen INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS keys (
        hash TEXT PRIMARY KEY,
        account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        used INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS passkeys (
        id TEXT PRIMARY KEY,
        account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        pubkey BLOB NOT NULL,
        counter INTEGER NOT NULL,
        transports TEXT NOT NULL,
        created INTEGER NOT NULL,
        aaguid TEXT,
        synced INTEGER,
        used INTEGER
      );
      CREATE TABLE IF NOT EXISTS world (
        k TEXT PRIMARY KEY,
        v TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS keys_account ON keys(account);
      CREATE INDEX IF NOT EXISTS passkeys_account ON passkeys(account);
    `);
    // bases créées avant ces colonnes (v0.12.0) : on les ajoute, les passkeys déjà là restent sans détail
    const cols = this.db
      .prepare('PRAGMA table_info(passkeys)')
      .all()
      .map((c) => c.name);
    for (const [col, type] of [
      ['aaguid', 'TEXT'],
      ['synced', 'INTEGER'],
      ['used', 'INTEGER'],
    ])
      if (!cols.includes(col)) this.db.exec(`ALTER TABLE passkeys ADD COLUMN ${col} ${type}`);
    const q = (sql) => this.db.prepare(sql);
    this.q = {
      names: q('SELECT name FROM accounts'),
      insert: q('INSERT INTO accounts (id, name, created, seen) VALUES (?, ?, ?, ?)'),
      get: q('SELECT id, name, progress FROM accounts WHERE id = ?'),
      byKey: q(
        'SELECT a.id, a.name, a.progress FROM keys k JOIN accounts a ON a.id = k.account WHERE k.hash = ?',
      ),
      byCode: q('SELECT id, name, progress FROM accounts WHERE recovery = ?'),
      addKey: q('INSERT INTO keys (hash, account, used) VALUES (?, ?, ?)'),
      useKey: q('UPDATE keys SET used = ? WHERE hash = ?'),
      trimKeys: q(
        `DELETE FROM keys WHERE account = ? AND hash NOT IN
           (SELECT hash FROM keys WHERE account = ? ORDER BY used DESC LIMIT ${MAX_KEYS})`,
      ),
      seen: q('UPDATE accounts SET seen = ? WHERE id = ?'),
      save: q('UPDATE accounts SET progress = ?, seen = ? WHERE id = ?'),
      worldGet: q('SELECT v FROM world WHERE k = ?'),
      worldSet: q('INSERT INTO world (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v'),
      setCode: q('UPDATE accounts SET recovery = ? WHERE id = ?'),
      hasCode: q('SELECT recovery IS NOT NULL AS has FROM accounts WHERE id = ?'),
      remove: q('DELETE FROM accounts WHERE id = ?'),
      purge: q('DELETE FROM accounts WHERE seen < ?'),
      passkey: q('SELECT id, account, pubkey, counter, transports FROM passkeys WHERE id = ?'),
      passkeysOf: q('SELECT id, transports, aaguid, synced, created, used FROM passkeys WHERE account = ?'),
      addPasskey: q(
        `INSERT INTO passkeys (id, account, pubkey, counter, transports, created, aaguid, synced)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ),
      usePasskey: q('UPDATE passkeys SET counter = ?, used = ? WHERE id = ?'),
    };
  }

  /** Nouveau compte au pseudo `name` (rendu unique). Renvoie le compte et la clé à donner au navigateur. */
  create(name, now = Date.now()) {
    const id = randomUUID(),
      free = uniqueName(
        name,
        this.q.names.all().map((r) => r.name),
      );
    this.q.insert.run(id, free, now, now);
    return { account: { id, name: free, progress: null }, key: this.addKey(id, now) };
  }

  /** Nouvelle clé de navigateur pour le compte `id`. */
  addKey(id, now = Date.now()) {
    const key = newKey();
    this.q.addKey.run(sha(key), id, now);
    this.q.trimKeys.run(id, id);
    return key;
  }

  /** Compte ouvert par la clé `key` d'un navigateur, ou null. */
  byKey(key, now = Date.now()) {
    if (typeof key !== 'string' || key.length !== 43) return null;
    const h = sha(key),
      a = this.q.byKey.get(h);
    if (!a) return null;
    this.q.useKey.run(now, h);
    this.q.seen.run(now, a.id);
    return { ...a };
  }

  get(id) {
    const a = this.q.get.get(id);
    return a ? { ...a } : null;
  }

  /** Progression enregistrée (texte JSON, à valider par readProgress), ou null. */
  progress(id) {
    const p = this.q.get.get(id)?.progress;
    if (!p) return null;
    try {
      return JSON.parse(p);
    } catch {
      return null;
    }
  }

  /** État de la ville gardé entre deux redémarrages (cours de la Bourse...), ou null. */
  getWorld(k) {
    const v = this.q.worldGet.get(k)?.v;
    try {
      return v ? JSON.parse(v) : null;
    } catch {
      return null;
    }
  }
  setWorld(k, v) {
    this.q.worldSet.run(k, JSON.stringify(v));
  }

  save(id, progress, now = Date.now()) {
    this.q.save.run(JSON.stringify(progress), now, id);
  }

  /** Nouveau code de récupération (l'ancien ne marche plus). Seule son empreinte est gardée. */
  newCode(id) {
    const code = newCode();
    this.q.setCode.run(sha(normalizeCode(code)), id);
    return code;
  }

  /** Le compte a-t-il un code de récupération ? */
  hasCode(id) {
    return !!this.q.hasCode.get(id)?.has;
  }

  byCode(raw) {
    const c = normalizeCode(raw);
    const a = c && this.q.byCode.get(sha(c));
    return a ? { ...a } : null;
  }

  passkey(credId) {
    const p = this.q.passkey.get(credId);
    return p ? { ...p, transports: JSON.parse(p.transports) } : null;
  }

  /** Passkeys du compte : de quoi les exclure à la création (id, transports) et les décrire au joueur. */
  passkeysOf(id) {
    return this.q.passkeysOf.all(id).map((p) => ({
      id: p.id,
      transports: JSON.parse(p.transports),
      aaguid: p.aaguid,
      synced: p.synced === null ? null : !!p.synced,
      created: p.created,
      used: p.used,
    }));
  }

  /** Enregistre une passkey. Renvoie false si le compte en a déjà trop. */
  addPasskey(id, cred, now = Date.now()) {
    if (this.q.passkeysOf.all(id).length >= MAX_PASSKEYS) return false;
    this.q.addPasskey.run(
      cred.id,
      id,
      cred.publicKey,
      cred.counter,
      JSON.stringify(cred.transports || []),
      now,
      cred.aaguid || null,
      cred.synced === undefined ? null : cred.synced ? 1 : 0,
    );
    return true;
  }

  /** Connexion réussie avec la passkey `credId` : nouveau compteur, date d'usage. */
  usePasskey(credId, counter, now = Date.now()) {
    this.q.usePasskey.run(counter, now, credId);
  }

  remove(id) {
    this.q.remove.run(id);
  }

  /** Supprime les comptes que personne n'a ouverts depuis `ms`. Renvoie leur nombre. */
  purge(ms, now = Date.now()) {
    return Number(this.q.purge.run(now - ms).changes);
  }

  close() {
    this.db.close();
  }
}

export { Accounts, CODE_LEN, MAX_KEYS, normalizeCode };
