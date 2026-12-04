// Génère les voix de la radio et du GPS (public/voice/*.mp3) à partir de src/audio/radioScript.js.
// Ne synthétise que les répliques sans fichier, puis supprime les fichiers qui ne servent plus.
// Prérequis : un Mac Apple Silicon (Qwen3-TTS tourne avec MLX), uv (https://docs.astral.sh/uv/) et ffmpeg.
// Les modèles (~4,5 Go) sont téléchargés une fois, dans ~/.cache/grand-theft-baguette/voices et le cache
// Hugging Face. Les voix de référence des personnages sont versionnées dans tools/voices/.
// Usage : npm run voices            (ajoute --force pour tout régénérer)
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VOICES, allLines, clipId } from '../src/audio/radioScript.js';
import { ZN } from '../src/world/layout.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'public', 'voice');
const cache = join(homedir(), '.cache', 'grand-theft-baguette', 'voices');
const force = process.argv.includes('--force');

const lines = allLines([...new Set(ZN.flat())]);
mkdirSync(out, { recursive: true });
const have = new Set(readdirSync(out).filter((f) => f.endsWith('.mp3')));
const want = new Set(lines.map((l) => clipId(l) + '.mp3'));

const jobs = lines
  .filter((l) => force || !have.has(clipId(l) + '.mp3'))
  .map((l) => ({ id: clipId(l), name: l.v, text: l.t }));

if (jobs.length) {
  console.log(`${jobs.length} réplique(s) à générer sur ${lines.length}.`);
  const jobFile = join(tmpdir(), 'gtb-voice-jobs.json');
  writeFileSync(jobFile, JSON.stringify({ voices: VOICES, jobs }));
  const py = fileURLToPath(new URL('radio_voices.py', import.meta.url));
  const r = spawnSync(
    'uv',
    [
      'run',
      '--no-project',
      '--python',
      '3.12',
      '--with',
      'mlx-audio==0.6.9',
      '--with',
      'kokoro-onnx==0.6.1',
      '--with',
      'soundfile',
      'python',
      '-I',
      py,
      jobFile,
      cache,
      out,
      join(root, 'tools', 'voices'),
    ],
    // le protocole xet de Hugging Face se bloque sur certaines connexions : téléchargement HTTP classique
    { stdio: 'inherit', env: { ...process.env, HF_HUB_DISABLE_XET: '1' } },
  );
  if (r.status !== 0) process.exit(r.status ?? 1);
} else console.log('Toutes les répliques sont déjà générées.');

let removed = 0;
for (const f of have)
  if (!want.has(f)) {
    rmSync(join(out, f));
    removed++;
  }
if (removed) console.log(`${removed} fichier(s) obsolète(s) supprimé(s).`);
if (!existsSync(join(out, 'CREDITS.txt'))) console.warn('Attention : public/voice/CREDITS.txt manquant.');
