"""Lazy loader and lookup for open-dict-data/ipa-dict.

The upstream files are UTF-8 tab-separated rows: WORD<TAB>IPA.
Dictionaries are downloaded on first use and cached locally.
"""
from __future__ import annotations

import os
import urllib.request
from pathlib import Path
from typing import Iterable

REPOSITORY = "https://raw.githubusercontent.com/open-dict-data/ipa-dict"
DEFAULT_REF = "master"
CACHE_DIR = Path(os.environ.get(
    "TADA_IPA_CACHE", str(Path.home() / ".tada" / "language" / "ipa-dict")
)).expanduser()

# BCP-47 / application locale -> ipa-dict filename stem.
LANGUAGE_FILES = {
    "ja": "ja", "ja-jp": "ja",
    "en": "en_US", "en-us": "en_US", "en-gb": "en_UK", "en-uk": "en_UK",
    "de": "de", "es-es": "es_ES", "es-mx": "es_MX",
    "fr-fr": "fr_FR", "fr-ca": "fr_QC", "fr-qc": "fr_QC",
    "ko": "ko", "zh": "zh_hans", "zh-cn": "zh_hans",
    "zh-tw": "zh_hant", "zh-hk": "yue", "yue": "yue",
    "ar": "ar", "fa": "fa", "fi": "fi", "is": "is",
    "jam": "jam", "km": "km", "ms": "ma", "id": "ma",
    "nb": "nb", "nl": "nl", "or": "or", "ro": "ro",
    "sv": "sv", "sw": "sw", "vi": "vi_N",
    "vi-north": "vi_N", "vi-central": "vi_C", "vi-south": "vi_S",
    "pt-br": "pt_BR", "eo": "eo", "tts": "tts",
}


def normalize_language(language: str) -> str:
    key = language.strip().replace("_", "-").lower()
    try:
        return LANGUAGE_FILES[key]
    except KeyError as exc:
        supported = ", ".join(sorted(LANGUAGE_FILES))
        raise ValueError(f"Unsupported ipa-dict language '{language}'. Known locale aliases: {supported}") from exc


def _dictionary_path(stem: str, ref: str = DEFAULT_REF) -> Path:
    return CACHE_DIR / f"{stem}-{ref.replace('/', '_')}.txt"


def ensure_dictionary(language: str, ref: str = DEFAULT_REF) -> Path:
    stem = normalize_language(language)
    destination = _dictionary_path(stem, ref)
    if destination.is_file() and destination.stat().st_size:
        return destination

    destination.parent.mkdir(parents=True, exist_ok=True)
    url = f"{REPOSITORY}/{ref}/data/{stem}.txt"
    temporary = destination.with_suffix(destination.suffix + ".part")
    request = urllib.request.Request(url, headers={"User-Agent": "TADA-Language-Module/1.0"})
    try:
        with urllib.request.urlopen(request, timeout=45) as response, temporary.open("wb") as output:
            while chunk := response.read(1024 * 1024):
                output.write(chunk)
        if temporary.stat().st_size == 0:
            raise RuntimeError(f"Downloaded empty IPA dictionary: {url}")
        temporary.replace(destination)
    finally:
        temporary.unlink(missing_ok=True)
    return destination


def load_dictionary(language: str, ref: str = DEFAULT_REF) -> dict[str, list[str]]:
    """Load a complete language file into memory; keys are written forms."""
    path = ensure_dictionary(language, ref)
    result: dict[str, list[str]] = {}
    with path.open("r", encoding="utf-8") as stream:
        for line in stream:
            line = line.rstrip("\n\r")
            if not line or "\t" not in line:
                continue
            word, ipa = line.split("\t", 1)
            if word and ipa:
                result.setdefault(word, []).append(ipa)
    return result


def lookup(word: str, language: str = "ja-JP", ref: str = DEFAULT_REF) -> list[str]:
    """Return IPA pronunciations; empty list means no exact dictionary entry."""
    dictionary = load_dictionary(language, ref)
    query = word.strip()
    matches = dictionary.get(query)
    if matches is None and normalize_language(language) in {"en_US", "en_UK"}:
        matches = dictionary.get(query.lower()) or dictionary.get(query.upper())
    return matches or []


def available_languages() -> dict[str, str]:
    """Return locale aliases mapped to upstream ipa-dict filenames."""
    return dict(LANGUAGE_FILES)
