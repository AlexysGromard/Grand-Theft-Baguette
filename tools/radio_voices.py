# Synthèse des répliques de la radio, appelée par tools/radio-voices.mjs (voir ce fichier).
# Entrée : un JSON {voices, jobs: [{id, name, text}]}, le dossier de cache, le dossier de sortie et celui des
# voix de référence. Chaque réplique est rognée, mise au même niveau sonore puis encodée en mp3 mono.
import hashlib
import json
import subprocess
import sys
import urllib.request
from pathlib import Path

import numpy as np
import soundfile as sf

KOKORO_URL = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
QWEN_DESIGN = "mlx-community/Qwen3-TTS-12Hz-1.7B-VoiceDesign-8bit"
QWEN_BASE = "mlx-community/Qwen3-TTS-12Hz-1.7B-Base-8bit"
TARGET_RMS = 0.1  # ~ -20 dBFS : toutes les voix au même niveau


def fetch(url, dest):
    if dest.exists():
        return dest
    print(f"Téléchargement de {dest.name}...", flush=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    urllib.request.urlretrieve(url, tmp)
    tmp.rename(dest)
    return dest


def ref_name(name, v):
    h = hashlib.sha1((v["design"] + "|" + v["sample"]).encode()).hexdigest()[:8]
    return f"{name}-{h}.flac"


def main(job_file, cache_dir, out_dir, ref_dir):
    data = json.loads(Path(job_file).read_text())
    voices, jobs = data["voices"], data["jobs"]
    cache, out, refs = Path(cache_dir), Path(out_dir), Path(ref_dir)
    cache.mkdir(parents=True, exist_ok=True)
    refs.mkdir(parents=True, exist_ok=True)
    models = {}

    def model(key):
        if key not in models:
            if key == "kokoro":
                from kokoro_onnx import Kokoro

                models[key] = Kokoro(
                    str(fetch(KOKORO_URL + "kokoro-v1.0.int8.onnx", cache / "kokoro-v1.0.int8.onnx")),
                    str(fetch(KOKORO_URL + "voices-v1.0.bin", cache / "voices-v1.0.bin")),
                )
            else:
                from mlx_audio.tts.utils import load_model

                print(f"Chargement de {key}...", flush=True)
                models[key] = load_model(key)
        return models[key]

    def qwen_audio(results):
        return np.concatenate([np.array(r.audio, dtype=np.float32) for r in results])

    # Voix de référence : créées une fois à partir de leur description, puis gardées dans le dépôt pour
    # que chaque personnage garde la même voix d'une génération à l'autre.
    wanted_refs = {ref_name(n, v) for n, v in voices.items() if v["engine"] == "qwen"}
    for name in sorted({j["name"] for j in jobs}):
        v = voices[name]
        if v["engine"] != "qwen" or (refs / ref_name(name, v)).exists():
            continue
        print(f"Création de la voix {name}...", flush=True)
        m = model(QWEN_DESIGN)
        a = qwen_audio(m.generate_voice_design(text=v["sample"], language="French", instruct=v["design"]))
        sf.write(refs / ref_name(name, v), a, m.sample_rate)
    for f in refs.glob("*.flac"):
        if f.name not in wanted_refs:
            f.unlink()

    def synth(text, name):
        v = voices[name]
        if v["engine"] == "kokoro":
            audio, sr = model("kokoro").create(text, voice=v["voice"], speed=v.get("speed", 1), lang="fr-fr")
            return np.asarray(audio, dtype=np.float32), sr, 1
        m = model(QWEN_BASE)
        res = m.generate(
            text=text, ref_audio=str(refs / ref_name(name, v)), ref_text=v["sample"], lang_code="french"
        )
        return qwen_audio(res), m.sample_rate, v.get("speed", 1)

    for i, job in enumerate(jobs, 1):
        a, sr, tempo = synth(job["text"], job["name"])
        # rognage des silences au début et à la fin (seuil relatif au pic)
        loud = np.nonzero(np.abs(a) > 0.02 * np.abs(a).max())[0]
        if len(loud):
            a = a[max(0, loud[0] - int(0.02 * sr)) : loud[-1] + int(0.08 * sr)]
        rms = np.sqrt(np.mean(a**2)) or 1
        a = a * min(TARGET_RMS / rms, 0.95 / (np.abs(a).max() or 1))
        af = ["-af", f"atempo={tempo}"] if tempo != 1 else []
        subprocess.run(
            ["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(sr), "-ac", "1", "-i", "-",
             *af, "-ar", "24000", "-b:a", "32k", str(out / f"{job['id']}.mp3")],
            input=a.astype("<f4").tobytes(),
            check=True,
        )
        if i % 10 == 0 or i == len(jobs):
            print(f"  {i}/{len(jobs)}", flush=True)


if __name__ == "__main__":
    main(*sys.argv[1:5])
