"""将「爱听写听力高频词」CSV 转为 3 个公共内置词书 Pack JSON 与 Cloudflare D1 Seed SQL。

用法：
  python tools/import_listening_csv.py "F:\\Agent_File(All Kind)\\Yyyyyjp\\剑雅阅读\\爱听写听力高频词_精简版.csv"
"""
from __future__ import annotations

import csv
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PACK_DIR = ROOT / "app" / "server" / "content" / "packs"
CLOUD_DIR = ROOT / "app" / "cloud"

PUBLIC_USER_ID = "__public__"


def sql_str(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit("用法: python tools/import_listening_csv.py <csv_path>")
    csv_path = Path(sys.argv[1])
    if not csv_path.is_file():
        raise SystemExit(f"找不到文件: {csv_path}")

    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))

    defs = [
        (
            "ielts-listening-answers",
            "听力高频词",
            "答案词",
            "雅思听力高频 · 答案词（1638词）",
            101,
            lambda ch: ch.startswith("答案词"),
        ),
        (
            "ielts-listening-script",
            "听力高频词",
            "原文词",
            "雅思听力高频 · 原文高频词（1864词）",
            102,
            lambda ch: ch.startswith("听力原文"),
        ),
        (
            "ielts-listening-phrases",
            "听力高频词",
            "高频词组",
            "雅思听力高频 · 常用词组（401条）",
            103,
            lambda ch: not ch.startswith("答案词") and not ch.startswith("听力原文"),
        ),
    ]

    now_ts = int(time.time())
    PACK_DIR.mkdir(parents=True, exist_ok=True)
    r2_dir = CLOUD_DIR / ".r2_packs"
    r2_dir.mkdir(parents=True, exist_ok=True)
    sql_lines = ["-- 公共内置听力高频词书摘要（详情存 R2，所有用户共享只读）"]

    for pid, book, passage, title, order, pred in defs:
        items: list[dict] = []
        chapters: list[str] = []
        seen_ch: set[str] = set()

        for r in rows:
            ch = (r.get("章节") or "").strip()
            if not pred(ch):
                continue
            word = (r.get("单词") or "").strip()
            s_long = (r.get("例句（长）") or "").strip()
            s_short = (r.get("例句（短）") or "").strip()
            if not word:
                continue
            if ch and ch not in seen_ch:
                seen_ch.add(ch)
                chapters.append(ch)
            items.append(
                {
                    "word": word,
                    "phonetic": (r.get("音标") or "").strip(),
                    "meaning": (r.get("中文释义") or "").strip(),
                    "chapter": ch,
                    "sentence": s_long or s_short,
                    "sentenceShort": s_short or s_long,
                    "answers": [word],
                }
            )

        meta = {
            "book": book,
            "test": "",
            "passage": passage,
            "title": title,
            "order": order,
            "note": "雅思听力高频词精简版，支持长句/短句/混合切换与全站共享语音缓存",
            "hasDualLength": True,
            "chapters": chapters,
        }
        counts = {"sentences": 0, "questions": 0, "words": 0, "items": len(items)}
        summary = {
            "id": pid,
            "kind": "deck",
            "origin": "builtin",
            "meta": meta,
            "counts": counts,
            "attempt": None,
            "hasReview": False,
            "hasGuide": False,
        }
        doc = {
            "schemaVersion": 1,
            "id": pid,
            "kind": "deck",
            "origin": "builtin",
            "meta": meta,
            "items": items,
        }
        detail = {
            **summary,
            "paragraphs": [],
            "questionGroups": [],
            "lexicon": {},
            "items": items,
            "review": None,
            "guide": None,
        }

        out_json = PACK_DIR / f"{pid}.json"
        out_json.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

        r2_json = r2_dir / f"{pid}.json"
        det_s = json.dumps(detail, ensure_ascii=False, separators=(",", ":"))
        r2_json.write_text(det_s, encoding="utf-8")

        sum_s = json.dumps(summary, ensure_ascii=False, separators=(",", ":"))
        r2_ref = json.dumps({"$r2": f"packs/{pid}.json"}, ensure_ascii=False, separators=(",", ":"))
        print(
            f"Wrote {out_json.name}: items={len(items)}, chapters={len(chapters)}, "
            f"r2_kb={len(det_s.encode('utf-8')) / 1024:.1f}"
        )

        sql_lines.append(
            "INSERT INTO packs(user_id,id,kind,origin,title,mtime,summary_json,detail_json) VALUES("
            + ",".join(
                [
                    sql_str(PUBLIC_USER_ID),
                    sql_str(pid),
                    sql_str("deck"),
                    sql_str("builtin"),
                    sql_str(title),
                    str(now_ts),
                    sql_str(sum_s),
                    sql_str(r2_ref),
                ]
            )
            + ") ON CONFLICT(user_id,id) DO UPDATE SET "
            "kind=excluded.kind, origin=excluded.origin, title=excluded.title, "
            "mtime=excluded.mtime, summary_json=excluded.summary_json, detail_json=excluded.detail_json;"
        )

    sf = CLOUD_DIR / "seed_public_decks.sql"
    sf.write_text("\n".join(sql_lines) + "\n", encoding="utf-8")
    print(f"Generated {sf.name} ({sf.stat().st_size} bytes) + R2 JSONs in {r2_dir}")


if __name__ == "__main__":
    main()
