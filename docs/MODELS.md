# Where everything came from

Nothing here is downloaded when Tada is built or used. This page is for anyone who wants to check the files or rebuild them.

## Models

`npm run verify-models` checks every part against the fingerprints in `web/public/models/manifest.json`. Files are cut into 40 MB parts because GitHub refuses files over 100 MB.

| Part | Model | Original file | SHA-256 |
|---|---|---|---|
| Mind | Qwen3 0.6B, Q4_K_M by Unsloth, Apache 2.0 | `Qwen3-0.6B-Q4_K_M.gguf`, joined from the npm packages `tripilot-model-qwen-part-1` to `-5` (0.1.0-alpha.1) | `ac2d97712095a558e31573f62f466a3f9d93990898b0ec79d7c974c1780d524a` |
| Hearing | SenseVoice Small, int8, FunASR Model Licence 1.1 | `sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17.tar.bz2` from the sherpa-onnx `asr-models` release | `7d1efa2138a65b0b488df37f8b89e3d91a60676e416f515b952358d83dfd347e` |
| Hearing | Silero VAD v6, MIT | `silero_vad_v6.onnx` from the npm package `@ricky0123/vad-web` | `1a153a22f4509e292a94e67d6f9b85e8deb25b4988682b7e174c65279d8788e3` |
| Voice | Supertonic 3, int8, BigScience Open RAIL-M | `sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2` from the sherpa-onnx `tts-models` release | `82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427` |

The Qwen3 file comes from a third party's npm packages. Its contents match the fingerprint those packages declare for Unsloth's original file, but that was not compared with the original publisher's own copy.

To rebuild: put the unpacked originals in one folder and run `python3 tools/build-models.py FOLDER`.

## Knowledge

| File | Source |
|---|---|
| `wiki.bin` | `tools/notes/en.tsv`, then `corpus.tgz` from LGDoor/Dump-of-Simple-English-Wiki |
| `notes-ja.bin` | `tools/notes/ja.tsv` |
| `countries.bin` | factbook/factbook.json |
| `words.bin` | npm package `wordnet-db` 3.1.14 |
| `ja-en.bin`, `en-ja.bin` | PyPI package `jamdict-data` 1.5 (JMdict and JMnedict) |
| `ipa-en.bin`, `ipa-ja.bin` | open-dict-data/ipa-dict, the same dictionaries as `src/tada_language` |

To rebuild: `python3 tools/build-data.py FOLDER`. The expected folder layout is at the end of that script.
