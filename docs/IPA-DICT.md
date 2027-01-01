# TADA IPA dictionary integration

TADA uses [open-dict-data/ipa-dict](https://github.com/open-dict-data/ipa-dict) as a pronunciation lexicon, not as a TTS model or general translation dictionary.

## Behavior

- On first lookup for a locale, downloads that locale's UTF-8 TSV file from the upstream `data/` directory.
- Each TSV row is `WORD<TAB>IPA`.
- Stores the file under `~/.tada/language/ipa-dict` (override with `TADA_IPA_CACHE`).
- Subsequent lookups use the local cached file; no network is needed after download.
- Unsupported locale identifiers raise a clear `ValueError`.

## Example

```python
from tada_language.ipa_dict import lookup

pronunciations = lookup("こんにちは", "ja-JP")
print(pronunciations)

english = lookup("hello", "en-US")
print(english)
```

## Supported source files

The upstream repository includes Japanese (`ja`), US/UK English (`en_US`, `en_UK`), Korean, German, Spanish, French, Mandarin, Cantonese and additional languages. Locale aliases are maintained in `src/tada_language/ipa_dict.py`.

## TTS integration

The recommended pipeline is:

1. Detect the text language / locale.
2. Look up words or phrases in ipa-dict where an exact entry exists.
3. Pass IPA to a TTS engine only if that engine explicitly supports IPA input or has a validated grapheme-to-phoneme interface.
4. Otherwise send the original text to the TTS engine. Do not blindly replace text with IPA.

IPA-dict is a pronunciation lexicon. It does not provide speech recognition, translation, language detection, voice models, or complete pronunciations for arbitrary sentences.

## Licensing

The upstream repository describes the project as MIT-licensed unless otherwise specified, and explicitly notes that some third-party datasets retain separate licences. Review upstream credits and the relevant language's source licence before bundling or redistributing dictionary data. Keep attribution and licence notices with distributed copies.

Source: https://github.com/open-dict-data/ipa-dict
