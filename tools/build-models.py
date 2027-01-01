#!/usr/bin/env python3
"""Split the downloaded models into parts that ship inside this repository.

You do not need this to run TADA: the parts are already in web/public/models.
It is here so the bundle can be rebuilt and checked from the original releases.

    python3 tools/build-models.py SOURCE_DIR

SOURCE_DIR must contain the unpacked originals listed in docs/MODELS.md.
Needs: pip install onnx numpy
"""
import hashlib, json, shutil, sys
from pathlib import Path
import numpy as np
import onnx

PART = 40 * 1024 * 1024  # GitHub warns above 50 MB and refuses above 100 MB.
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "public" / "models"


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def add(model: str, name: str, data: bytes) -> dict:
    folder = OUT / model
    folder.mkdir(parents=True, exist_ok=True)
    parts = []
    for i in range(0, len(data), PART):
        chunk = data[i:i + PART]
        part = f"{name}.{i // PART:02d}.bin"
        (folder / part).write_bytes(chunk)
        parts.append({"path": f"{model}/{part}", "bytes": len(chunk), "sha256": sha(chunk)})
    return {"name": name, "bytes": len(data), "sha256": sha(data), "parts": parts}


def main(src: Path) -> None:
    if OUT.exists():
        shutil.rmtree(OUT)
    sense = src / "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17"
    tonic = src / "sherpa-onnx-supertonic-3-tts-int8-2026-05-11"

    meta = {p.key: p.value for p in onnx.load(sense / "model.int8.onnx").metadata_props}
    tokens = [line.rsplit(" ", 1)[0] for line in
              (sense / "tokens.txt").read_text("utf8").rstrip("\n").split("\n")]
    ears = {
        "negMean": [float(x) for x in meta["neg_mean"].split(",")],
        "invStddev": [float(x) for x in meta["inv_stddev"].split(",")],
        "lfrWindow": int(meta["lfr_window_size"]), "lfrShift": int(meta["lfr_window_shift"]),
        "normalizeSamples": meta["normalize_samples"] == "1",
        "languages": {k: int(meta["lang_" + k]) for k in ("auto", "zh", "en", "yue", "ja", "ko")},
        "withItn": int(meta["with_itn"]), "tokens": tokens,
    }

    raw = (tonic / "voice.bin").read_bytes()
    dims = np.frombuffer(raw[:48], np.int64).tolist()
    cfg = json.loads((tonic / "tts.json").read_text())
    voice = {
        "sampleRate": cfg["ae"]["sample_rate"], "baseChunk": cfg["ae"]["base_chunk_size"],
        "compress": cfg["ttl"]["chunk_compress_factor"], "latentDim": cfg["ttl"]["latent_dim"],
        "ttl": dims[:3], "dp": dims[3:],
    }

    js = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":")).encode()
    groups = [
        {"id": "ears", "files": [
            add("ears", "vad.onnx", (src / "silero_vad_v6.onnx").read_bytes()),
            add("ears", "ears.json", js(ears)),
            add("ears", "sensevoice.onnx", (sense / "model.int8.onnx").read_bytes()),
        ]},
        {"id": "voice", "files": [
            add("voice", "voice.json", js(voice)),
            add("voice", "styles.f32", raw[48:]),
            add("voice", "indexer.i32", (tonic / "unicode_indexer.bin").read_bytes()),
            *[add("voice", f"{n}.onnx", (tonic / f"{n}.int8.onnx").read_bytes())
              for n in ("duration_predictor", "text_encoder", "vector_estimator", "vocoder")],
        ]},
        {"id": "brain", "files": [
            add("brain", "qwen3-0.6b-q4_k_m.gguf", (src / "qwen3-0.6b-q4_k_m.gguf").read_bytes()),
        ]},
    ]
    for g in groups:
        g["bytes"] = sum(f["bytes"] for f in g["files"])
    version = sha(json.dumps(groups, sort_keys=True).encode())[:12]
    (OUT / "manifest.json").write_text(json.dumps({"version": version, "groups": groups}, indent=1) + "\n")
    print(version, {g["id"]: f'{g["bytes"] / 1e6:.0f} MB' for g in groups})


if __name__ == "__main__":
    main(Path(sys.argv[1]))
