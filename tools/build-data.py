#!/usr/bin/env python3
"""Build the offline knowledge pack in web/public/data.

    python3 tools/build-data.py SOURCE_DIR

SOURCE_DIR holds the originals listed in docs/MODELS.md: the Simple English
Wikipedia text dump, factbook.json, WordNet, JMdict and the two ipa-dict files.
"""
import gzip, html, json, re, sqlite3, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "public" / "data"


def save(name: str, text: str) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    # mtime=0 keeps rebuilds byte-identical. ".bin" stops web servers from
    # announcing the file as gzip and unpacking it behind the app's back.
    data = gzip.compress(text.encode("utf8"), 9, mtime=0)
    (OUT / name).write_bytes(data)
    print(f"{name}: {len(text) / 1e6:.1f} MB text, {len(data) / 1e6:.1f} MB shipped")


BORING = re.compile(
    r"is a commune|is a main-belt asteroid|is a tributary of|is a municipality|is a (small )?(village|town|city|township|"
    r"hamlet|civil parish) (of|in|located)|is an? (unincorporated|census-designated)|^statistics of|may (also )?(mean|refer)|"
    r"could mean|can mean|is the \d+(st|nd|rd|th) day of the year|is a football club|is a (japanese |former )*football player|"
    r"is a river (in|of)|is an arrondissement|is a district|is a canton|was a (common|leap) year", re.I)
SKIP_TITLE = re.compile(r"^\d+ |^\d+s?( BC)?$|^List of|\d{4}[-–]\d{2}|^(January|February|March|April|May|June|July|August|"
                        r"September|October|November|December) \d+$|\(disambiguation\)", re.I)
# Whoever holds an office or a record changes; a 2013 text must not answer that.
STALE = re.compile(r"\b(current(ly)?|as of 20\d\d|incumbent|at the moment|right now|so far|the latest|upcoming)\b", re.I)


def wiki(src: Path) -> None:
    # Our own notes come first. They fill gaps and replace weak or dated articles.
    out = [l for l in (ROOT / "tools" / "notes" / "en.tsv").read_text("utf8").split("\n") if l]
    seen = {l.split("\t")[0].lower() for l in out}
    out = [l + "\t1" for l in out]  # the mark lets the search prefer them
    print(len(out), "notes of our own")
    for article in (src / "corpus.txt").read_text("utf8").split("\n\n"):
        lines = [l.strip() for l in article.strip().split("\n") if l.strip()]
        if len(lines) < 2:
            continue
        title, body = lines[0], lines[1:]
        if SKIP_TITLE.search(title) or title.lower() in seen or BORING.search(body[0]):
            continue
        text = ""
        for line in body:
            if len(line) < 25 or line.endswith(":"):  # section headings left by the dump
                continue
            for s in re.split(r"(?<=[.!?])\s+(?=[A-Z\"'0-9])", line):
                if STALE.search(s) or "formula_" in s:
                    continue
                if len(text) + len(s) > 620:
                    break
                text += (" " if text else "") + s
            if len(text) > 420:
                break
        text = re.sub(r"\(\s*[;,]*\s*\)", "", re.sub(r"\s+", " ", text)).strip()
        if len(text) < 60:
            continue
        seen.add(title.lower())
        out.append(f"{title}\t{text}")
    print(len(out), "articles")
    save("wiki.bin", "\n".join(out))


TAG = re.compile(r"<[^>]+>")


def clean(value) -> str:
    return re.sub(r"\s+", " ", html.unescape(TAG.sub("", str(value or "")))).strip()


# The Factbook words these entries in a way the pattern below cannot read.
CURRENCY = {"United States": "US dollars (USD)", "Ecuador": "US dollars (USD)", "El Salvador": "US dollars (USD)",
            "Puerto Rico": "US dollars (USD)", "Guam": "US dollars (USD)", "Palau": "US dollars (USD)",
            "Timor-Leste": "US dollars (USD)", "Thailand": "baht (THB)", "Kuwait": "Kuwaiti dinars (KWD)",
            "Belarus": "Belarusian rubles (BYN)", "Eswatini": "emalangeni (SZL)"}


def countries(src: Path) -> None:
    get = lambda d, *ks: get(d.get(ks[0], {}), *ks[1:]) if ks and isinstance(d, dict) else (d if not ks else "")
    out = []
    for f in sorted(src.glob("*/*.json")):
        d = json.loads(f.read_text("utf8"))
        gov, ppl, geo, eco = (d.get(k, {}) for k in ("Government", "People and Society", "Geography", "Economy"))
        name = clean(get(gov, "Country name", "conventional short form", "text"))
        if not name or name.lower() == "none":
            name = clean(get(gov, "Country name", "conventional long form", "text"))
        if not name or f.parent.name in ("world", "oceans", "meta"):
            continue
        name = re.sub(r"\s*\(.*?\)", "", name.split(";")[0]).strip()
        first = lambda s: re.split(r"[;(]| - ", clean(s))[0].strip(" ,")
        pop = clean(get(ppl, "Population", "total", "text")) or clean(get(ppl, "Population", "text"))
        area = clean(get(geo, "Area", "total ", "text")) or clean(get(geo, "Area", "total", "text"))
        rec = {
            "n": name, "code": f.stem,
            "capital": first(get(gov, "Capital", "name", "text")),
            "population": re.sub(r"\s*\(.*", "", pop), "year": (re.search(r"\((\d{4})", pop) or [None, ""])[1],
            "area": first(area),
            "languages": clean(get(ppl, "Languages", "Languages", "text") or get(ppl, "Languages", "text"))[:180],
            "religions": clean(get(ppl, "Religions", "text"))[:160],
            "government": first(get(gov, "Government type", "text")),
            "location": clean(get(geo, "Location", "text")).split(";")[0][:160],
            "climate": clean(get(geo, "Climate", "text")).split(";")[0][:140],
            "highest": clean(get(geo, "Elevation", "highest point", "text"))[:80],
            "industries": clean(get(eco, "Industries", "text"))[:160],
        }
        cur = clean(get(eco, "Exchange rates", "Currency", "text") or get(eco, "Exchange rates", "text"))
        m = re.match(r"([^()]+?)\s*\(([A-Z]{3})\)", cur)
        rec["currency"] = f"{m[1].strip()} ({m[2]})" if m else CURRENCY.get(name, "")
        out.append({k: v for k, v in rec.items() if v})
    print(len(out), "countries;", out[0])
    save("countries.bin", json.dumps(out, ensure_ascii=False, separators=(",", ":")))


def wordnet(src: Path) -> None:
    pos_name = {"noun": "noun", "verb": "verb", "adj": "adjective", "adv": "adverb"}
    entries: dict[str, list[str]] = {}
    for pos in ("noun", "verb", "adj", "adv"):
        gloss = {}
        for line in (src / f"data.{pos}").read_text("utf8").splitlines():
            if line.startswith("  "):
                continue
            g = line.split(" | ", 1)[1] if " | " in line else ""
            gloss[line[:8]] = re.split(r';\s*"', g)[0].strip().rstrip(";")
        for line in (src / f"index.{pos}").read_text("utf8").splitlines():
            if line.startswith("  "):
                continue
            p = line.split()
            word, n = p[0].replace("_", " "), int(p[2])
            if re.search(r"\d", word) or word.count(" ") > 2:
                continue
            tagged = int(p[3 + int(p[3]) + 2])  # how many senses were seen in real text
            senses = [gloss[o] for o in p[-n:]][:2 if tagged else 1]
            # most used part of speech first, so "run" is a verb before it is a noun
            entries.setdefault(word, []).append((-tagged, f"{pos_name[pos][0] if pos != 'adv' else 'r'}:" + "|".join(senses)))
    lines = [w + "\t" + "\t".join(s for _, s in sorted(v, key=lambda x: x[0])[:2]) for w, v in sorted(entries.items())]
    print(len(lines), "words")
    save("words.bin", "\n".join(lines))


def ipa(src: Path) -> None:
    for lang, name in (("en", "en_US.txt"), ("ja", "ja.txt")):
        rows = []
        for line in (src / name).read_text("utf8").splitlines():
            if "\t" in line:
                w, p = line.split("\t", 1)
                rows.append(w + "\t" + p.split(",")[0].strip().strip("/"))
        save(f"ipa-{lang}.bin", "\n".join(rows))


# Everyday phrases where the dictionary's first choice is not what people say.
BACK = {"thank you": "ありがとう\t", "thanks": "ありがとう\t", "computer": "コンピューター\t", "good night": "おやすみなさい\t", "goodbye": "さようなら\t",
        "sorry": "ごめんなさい\t", "please": "お願いします\tおねがいします", "yes": "はい\t", "no": "いいえ\t", "hello": "こんにちは\t", "good evening": "こんばんは\t",
        "run": "走る\tはしる", "eat": "食べる\tたべる", "teacher": "先生\tせんせい", "train": "電車\tでんしゃ", "car": "車\tくるま", "house": "家\tいえ",
        "work": "仕事\tしごと", "hot": "暑い\tあつい", "cold": "寒い\tさむい", "big": "大きい\tおおきい", "small": "小さい\tちいさい", "phone": "電話\tでんわ",
        "go": "行く\tいく", "come": "来る\tくる", "see": "見る\tみる", "buy": "買う\tかう", "book": "本\tほん", "rice": "ご飯\tごはん", "food": "食べ物\tたべもの",
        "money": "お金\tおかね", "happy": "嬉しい\tうれしい", "sad": "悲しい\tかなしい", "mother": "お母さん\tおかあさん", "father": "お父さん\tおとうさん",
        "study": "勉強する\tべんきょうする", "love": "愛\tあい", "fish": "魚\tさかな", "moon": "月\tつき", "sun": "太陽\tたいよう", "toilet": "トイレ\t", "station": "駅\tえき",
        "wind": "風\tかぜ", "sky": "空\tそら", "tree": "木\tき", "coffee": "コーヒー\t", "time": "時間\tじかん", "bed": "ベッド\t", "table": "テーブル\t", "door": "ドア\t",
        "shoes": "靴\tくつ", "woman": "女性\tじょせい", "man": "男性\tだんせい", "now": "今\tいま", "month": "月\tつき", "bread": "パン\t", "clothes": "服\tふく",
        "bag": "かばん\t", "red": "赤\tあか", "shop": "店\tみせ", "boy": "男の子\tおとこのこ", "doctor": "医者\tいしゃ", "word": "言葉\tことば"}


def japanese(src: Path) -> None:
    """Japanese words with their reading and English meaning, and a way back from English."""
    db = sqlite3.connect(src / "jam" / "jam.db")
    titles = {l.split("\t", 1)[0].lower() for l in gzip.open(OUT / "wiki.bin", "rt", encoding="utf8").read().split("\n")}
    def strip(g: str) -> str:
        while (shorter := re.sub(r"\([^()]*\)", "", g)) != g:  # innermost brackets first
            g = shorter
        return re.sub(r"\s+", " ", g).strip()
    group = lambda q: {k: v for k, v in _group(db.execute(q))}
    gloss = group("select s.idseq, g.text from SenseGloss g join Sense s on s.ID = g.sid where g.lang in ('eng', '') order by s.ID")
    kanji = group("select idseq, text from Kanji order by ID")
    kana = group("select idseq, text from Kana order by ID")
    rank: dict[int, int] = {}
    for idseq, tag in db.execute("select k.idseq, p.text from KJP p join Kanji k on k.ID = p.kid union all select k.idseq, p.text from KNP p join Kana k on k.ID = p.kid"):
        score = 100 - int(tag[2:]) if tag.startswith("nf") else {"ichi1": 92, "spec1": 75, "news1": 60}.get(tag, 20)
        # Words marked common by several word lists beat words marked by one.
        rank[idseq] = max(rank.get(idseq, 0), score) + 4
    found: dict[str, list[tuple[int, str]]] = {}
    back: dict[str, tuple[int, str]] = {}
    for idseq, gs in gloss.items():
        gs = [g for g in dict.fromkeys(strip(g) for g in gs) if g][:3]
        if not gs or idseq not in kana:
            continue
        r, read = rank.get(idseq, 0), kana[idseq][0]
        for form in (kanji.get(idseq, []) + kana[idseq])[:5]:
            # Very short kana are particles or have a dozen meanings each.
            if len(form) < 2 and not re.match(r"[\u4e00-\u9fff]", form):
                continue
            score = r + (30 if form in kanji.get(idseq, [form]) else 0)
            found.setdefault(form, []).append((score, f"{read if form != read else ''}\t{'; '.join(gs)}"))
        if r >= 20:
            for i, g in enumerate(gs[:2]):
                key = re.sub(r"^(to|a|an|the) ", "", g.lower())
                best = kanji.get(idseq, [read])[0]
                if key.count(" ") < 3 and r - i * 25 > back.get(key, (-99,))[0]:
                    back[key] = (r - i * 25, f"{best}\t{read if best != read else ''}")
    # 空 is both "sky" and "empty": keep the two best entries when both are common words.
    words = {}
    for form, xs in found.items():
        xs.sort(key=lambda x: -x[0])
        words[form] = xs[0][1] + ("\t" + xs[1][1] if len(xs) > 1 and xs[1][0] >= 75 else "")
    back.update({k: (999, v) for k, v in BACK.items()})
    names = 0
    ne = "select k.{c}, g.text from NETransGloss g join NETranslation t on t.ID = g.tid join {t} k on k.idseq = t.idseq"
    for q in (ne.format(c="text", t="NEKanji"), ne.format(c="text", t="NEKana")):
        for form, g in db.execute(q):
            g = re.sub(r"^Mt\.? ", "Mount ", strip(g))
            if len(form) > 2 and form not in words and g.lower() in titles:
                words[form] = f"\t{g}"; names += 1
    print(len(words), "Japanese forms,", names, "names;", len(back), "English keys")
    save("notes-ja.bin", (ROOT / "tools" / "notes" / "ja.tsv").read_text("utf8").strip())
    save("ja-en.bin", "\n".join(f"{w}\t{v}" for w, v in sorted(words.items())))
    save("en-ja.bin", "\n".join(f"{w}\t{v}" for w, (_, v) in sorted(back.items())))


def _group(rows):
    out: dict = {}
    for k, v in rows:
        out.setdefault(k, []).append(v)
    return out.items()


if __name__ == "__main__":
    ref = Path(sys.argv[1])
    wiki(ref / "Dump-of-Simple-English-Wiki")
    countries(ref / "factbook.json")
    wordnet(ref / "wn" / "package" / "dict")
    ipa(ref)
    japanese(ref)
