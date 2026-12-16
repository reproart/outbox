"""Regenerates src/main/local-embeddings/reference-vectors.json.

The vectors are what model2vec's own Python library produces for the texts below; the TypeScript port
(src/main/local-embeddings/model2vec.ts) has to reproduce them (reference-parity.test.ts).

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
target = pathlib.Path(__file__).resolve().parent.parent / "src/main/local-embeddings/reference-vectors.json"
target.write_text(json.dumps(out, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"wrote {len(out)} vectors to {target}")
