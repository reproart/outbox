"""Regenerates src/main/local-embeddings/reference-vectors.json.

The vectors are what model2vec's own Python library produces for the texts below; the TypeScript port
(src/main/local-embeddings/model2vec.ts) has to reproduce them (reference-parity.test.ts), the long ones too
(reference-vectors-long.json: the reference keeps only the first 512 tokens of a text).

    pip install model2vec
    python scripts/reference-embeddings.py            # downloads minishlab/potion-multilingual-128M
"""

import json
import pathlib
import unicodedata

from model2vec import StaticModel

TEXTS = [
    "Привет, мир! Это тест.",
    "hello world",
    "The quick brown fox jumps over the lazy dog",
    "Йога по утрам и ёлка во дворе",
    "Съешь ещё этих мягких французских булок, да выпей чаю",
    "Как настроить семантический поиск по заметкам",
    "where do I keep the invoices from last year",
    "Modbus — протокол простой и «вечный» в АСУ ТП, но его недостатки",
    "Запросить у Доменики недостающие документы",
    "#ai думанье",
    "Smarter Buildings Without the Carbon Trade-Off- Retrofitting",
    "https://github.com/reproart/rebox/issues/42?x=1&y=2",
    "def foo(x): return x*2  # comment",
    "1,234,567.89 руб. 12.12.2026 в 15:50",
    "emoji 🧪 test 🤖 ok",
    "“curly quotes” ‘single’ — em dash – en dash … ellipsis",
    "ﬁnancial ﬂow ligatures ﬃ",
    "ＦＵＬＬＷＩＤＴＨ ｔｅｘｔ １２３",
    "hello    world\ttabs\nand\n\nlines",
    "北京是中国的首都，上海是最大的城市",
    "Ünïcödé façade naïve café résumé",
    unicodedata.normalize("NFD", "Йога по утрам и ёлка во дворе"),
    unicodedata.normalize("NFD", "Ünïcödé façade naïve café résumé"),
    "Ёлки-палки",
]

model = StaticModel.from_pretrained("minishlab/potion-multilingual-128M")
vectors = model.encode(TEXTS)
out = [{"text": t, "vector": [round(float(x), 6) for x in v]} for t, v in zip(TEXTS, vectors)]
root = pathlib.Path(__file__).resolve().parent.parent
target = root / "src/main/local-embeddings/reference-vectors.json"
target.write_text(json.dumps(out, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"wrote {len(out)} vectors to {target}")

# Long texts: model2vec keeps only the first 512 tokens of a text (max_length in its config), and the port has to do
# the same. Built from the repository's own prose (Russian and English), so that no text is invented here.
def prose(path: str, start: int, length: int) -> str:
    return (root / path).read_text(encoding="utf-8")[start : start + length]


ru = "src/renderer/manual/ru/chats.md"
en = "docs/local-api.md"
LONG = [
    prose(ru, 0, 1500),  # about the limit
    prose(ru, 0, 4000),  # twice over it
    prose(ru, 2000, 12000),  # a long chunk
    prose(en, 0, 3000),
    prose(en, 500, 12000),
    prose(ru, 0, 3000) + "\n\n" + prose(en, 0, 3000),  # both languages in one text
    "word " * 3000,  # a very long text of one word
    prose(ru, 0, 800) + " 🧪🤖" * 400 + prose(ru, 800, 3000),  # unknown characters inside the first 512 tokens
    prose(ru, 0, 6000).replace(" ", "  \t "),  # whitespace to collapse
]
long_vectors = model.encode(LONG)
long_out = [{"text": t, "vector": [round(float(x), 6) for x in v]} for t, v in zip(LONG, long_vectors)]
long_target = root / "src/main/local-embeddings/reference-vectors-long.json"
long_target.write_text(json.dumps(long_out, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"wrote {len(long_out)} long vectors to {long_target}")
