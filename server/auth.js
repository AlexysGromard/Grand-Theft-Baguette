// Ouverture des comptes : la base (un fichier dans DATA_DIR, un volume Docker en production), le frein contre
// les codes de récupération essayés à la chaîne, et les passkeys (WebAuthn, avec SimpleWebAuthn).
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { Accounts } from './accounts.js';
import { Tries } from './tries.js';

const DATA_DIR = process.env.DATA_DIR || fileURLToPath(new URL('./data', import.meta.url));
mkdirSync(DATA_DIR, { recursive: true });
const accounts = new Accounts(join(DATA_DIR, 'accounts.db'));
// comptes que personne n'a ouverts depuis six mois : supprimés au démarrage
const purged = accounts.purge(183 * 24 * 3600_000);
if (purged) console.log(`${purged} compte(s) inactif(s) supprimé(s)`);

const RP_NAME = 'Grand Theft Baguette';
// une passkey appartient au domaine du site : celui de la page qui se connecte (déjà vérifiée par onAuth)
const rpOf = (origin) => new URL(origin).hostname;

// un code de 80 bits ne se devine pas ainsi ; et un robot ne remplit pas la base de comptes (et de pseudos pris)
const codeTries = new Tries(5, 100, 10 * 60_000);
const newTries = new Tries(20, 500, 60 * 60_000);

function registrationOptions(origin, account) {
  return generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: rpOf(origin),
    userName: account.name,
    userID: new TextEncoder().encode(account.id),
    attestationType: 'none',
    excludeCredentials: accounts.passkeysOf(account.id),
    // passkey « découvrable » : on se connecte sans taper de pseudo. Doigt, visage ou code exigé : la passkey
    // est le seul secret, et SimpleWebAuthn refuse par défaut une réponse sans cette vérification.
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
}

/** Passkey créée par le navigateur : renvoie true si elle est valide et enregistrée sur le compte. */
async function registerPasskey(origin, account, challenge, response) {
  try {
    const r = await verifyRegistrationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpOf(origin),
    });
    if (!r.verified) return false;
    const c = r.registrationInfo.credential;
    if (accounts.passkey(c.id)) return false;
    return accounts.addPasskey(account.id, {
      id: c.id,
      publicKey: c.publicKey,
      counter: c.counter,
      transports: c.transports,
    });
  } catch {
    return false;
  }
}

const loginOptions = (origin) =>
  generateAuthenticationOptions({ rpID: rpOf(origin), userVerification: 'required', allowCredentials: [] });

/**
 * Compte ouvert par une passkey (réponse du navigateur au défi `challenge`) : { account }, { unknown: true } si
 * le serveur ne connaît pas (ou plus) cette passkey, {} si elle est refusée.
 */
async function loginPasskey(origin, challenge, response) {
  try {
    const p = typeof response?.id === 'string' && accounts.passkey(response.id);
    if (!p) return { unknown: true };
    const r = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpOf(origin),
      credential: {
        id: p.id,
        publicKey: new Uint8Array(p.pubkey),
        counter: p.counter,
        transports: p.transports,
      },
    });
    if (!r.verified) return {};
    accounts.setCounter(p.id, r.authenticationInfo.newCounter);
    return { account: accounts.get(p.account) };
  } catch {
    return {};
  }
}

export { accounts, codeTries, newTries, loginOptions, loginPasskey, registerPasskey, registrationOptions };
