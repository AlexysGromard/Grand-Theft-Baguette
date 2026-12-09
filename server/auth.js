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
// gestionnaire de la passkey, d'après l'AAGUID que l'appareil annonce à la création (liste communautaire
// passkeydeveloper/passkey-authenticator-aaguids, réduite aux plus courants). Safari annonce souvent des zéros.
const PROVIDERS = {
  'fbfc3007-154e-4ecc-8c0b-6e020557d7bd': 'iCloud',
  'dd4ec289-e01d-41c9-bb89-70fa845d4bf2': 'iCloud',
  'ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4': 'Google',
  'adce0002-35bc-c60a-648b-0b25f1f05503': 'Chrome sur Mac',
  'b5397666-4885-aa6b-cebf-e52262a439a2': 'Chromium',
  '771b48fd-d3d4-4f74-9232-fc157ab0507a': 'Edge sur Mac',
  '08987058-cadc-4b81-b6e1-30de50dcbe96': 'Windows Hello',
  '9ddd1817-af5a-4672-a2b9-3e3dd95000a9': 'Windows Hello',
  '6028b017-b1d4-4c02-b4b3-afcdafc96bb2': 'Windows Hello',
  'd3452668-01fd-4c12-926c-83a4204853aa': 'Microsoft',
  'bada5566-a7aa-401f-bd96-45619a55120d': '1Password',
  'd548826e-79b4-db40-a3d8-11116f7e8349': 'Bitwarden',
  '531126d6-e717-415c-9320-3d9aa6981239': 'Dashlane',
  '53414d53-554e-4700-0000-000000000000': 'Samsung Pass',
  '50726f74-6f6e-5061-7373-50726f746f6e': 'Proton Pass',
  'fdb141b2-5d84-443e-8a35-4698c205a502': 'KeePassXC',
  'b84e4048-15dc-4dd0-8640-f4f60813c8af': 'NordPass',
  '0ea242b4-43c4-4a1b-8b17-dd6d0b6baec6': 'Keeper',
  'f3809540-7f14-49c1-a8b3-8f813b225541': 'Enpass',
};

/** Passkeys du compte telles que le joueur les voit : gestionnaire, synchronisée, créée, utilisée. */
const passkeyList = (accountId) =>
  accounts.passkeysOf(accountId).map((p) => ({
    by: PROVIDERS[p.aaguid] || null,
    synced: p.synced,
    created: p.created,
    used: p.used || null,
  }));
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
    excludeCredentials: accounts.passkeysOf(account.id).map(({ id, transports }) => ({ id, transports })),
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
    const { credential: c, aaguid, credentialBackedUp } = r.registrationInfo;
    if (accounts.passkey(c.id)) return false;
    return accounts.addPasskey(account.id, {
      id: c.id,
      publicKey: c.publicKey,
      counter: c.counter,
      transports: c.transports,
      aaguid,
      synced: credentialBackedUp,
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
    accounts.usePasskey(p.id, r.authenticationInfo.newCounter);
    return { account: accounts.get(p.account) };
  } catch {
    return {};
  }
}

export {
  accounts,
  codeTries,
  newTries,
  loginOptions,
  loginPasskey,
  passkeyList,
  registerPasskey,
  registrationOptions,
};
