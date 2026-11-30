"""内容包：列表、详情、热加载、导入自定义词表。"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

import content.loader as loader
import db
import parser
import services.pack_importer as pack_importer
from content.loader import DeckItem, Pack, PackMeta

router = APIRouter(tags=["packs"])


def _progress() -> dict[str, dict]:
    rows = db.query(
        "SELECT pack_id,"
        " SUM(CASE WHEN kind LIKE 'dictation_%' THEN 1 ELSE 0 END) AS d_n,"
        " SUM(CASE WHEN kind LIKE 'dictation_%' AND correct=1 THEN 1 ELSE 0 END) AS d_c,"
        " SUM(CASE WHEN kind='reading_question' THEN 1 ELSE 0 END) AS r_n,"
        " SUM(CASE WHEN kind='reading_question' AND correct=1 THEN 1 ELSE 0 END) AS r_c,"
        " MAX(created_at) AS last"
        " FROM attempts WHERE pack_id<>'' GROUP BY pack_id"
    )
    return {
        r["pack_id"]: {
            "dictation": {"attempts": r["d_n"] or 0, "correct": r["d_c"] or 0},
            "reading": {"answered": r["r_n"] or 0, "correct": r["r_c"] or 0},
            "lastAt": r["last"],
        }
        for r in rows
    }


EMPTY_PROGRESS = {"dictation": {"attempts": 0, "correct": 0},
                  "reading": {"answered": 0, "correct": 0}, "lastAt": None}


@router.get("/packs")
def list_packs():
    prog = _progress()
    items = []
    for p in loader.all_packs().values():
        s = p.summary()
        s["progress"] = prog.get(p.id, EMPTY_PROGRESS)
        items.append(s)
    items.sort(key=lambda x: (
        x["meta"].get("order") or 999,
        x["meta"].get("book", ""),
        x["meta"].get("test", ""),
        x["meta"].get("passage", ""),
    ))
    return {"items": items, "errors": loader.errors()}


@router.get("/packs/{pack_id}")
def get_pack(pack_id: str, answers: bool = Query(default=False, description="带答案（复盘用）")):
    pack = loader.get(pack_id)
    if not pack:
        raise HTTPException(404, "内容包不存在")
    data = pack.public(with_answers=answers)
    data["progress"] = _progress().get(pack_id, EMPTY_PROGRESS)
    return data


@router.post("/packs/reload")
def reload_packs():
    packs = loader.load_all(force=True)
    return {"loaded": len(packs), "ids": sorted(packs), "errors": loader.errors()}


class ImportDeckItem(BaseModel):
    word: str = ""
    sentence: str = ""
    translation: str = ""
    meaning: str = ""
    pos: str = ""
    phonetic: str = ""
    audio: str = ""
    audioStart: float | None = None
    audioEnd: float | None = None
    speaker: str = ""
    answers: list[str] = Field(default_factory=list)


class ImportText(BaseModel):
    name: str = ""
    text: str = Field(default="", max_length=400_000)
    book: str = "自定义"
    note: str = ""
    audio: str = ""
    items: list[ImportDeckItem] = Field(default_factory=list)


@router.post("/packs/import")
def import_text(req: ImportText):
    """导入听力高频词书（文本/CSV/内联挖空）或剑雅原声听力包（含时间戳音频），落盘为 deck JSON。"""
    deck_items: list[DeckItem] = []

    if req.items:
        for raw in req.items:
            sentence = (raw.sentence or "").strip()
            answers = [a.strip() for a in raw.answers if a and a.strip()]
            word = (raw.word or (answers[0] if answers else "")).strip()
            if not sentence and not word:
                continue
            deck_items.append(
                DeckItem(
                    word=word,
                    sentence=sentence,
                    translation=(raw.translation or "").strip(),
                    meaning=(raw.meaning or "").strip(),
                    pos=(raw.pos or "").strip(),
                    phonetic=(raw.phonetic or "").strip(),
                    audio=(raw.audio or req.audio or "").strip(),
                    audioStart=raw.audioStart,
                    audioEnd=raw.audioEnd,
                    speaker=(raw.speaker or "").strip(),
                    answers=answers or ([word] if word else []),
                )
            )
    elif req.text.strip():
        rows = parser.parse_text(req.text)
        for r in rows:
            deck_items.append(
                DeckItem(
                    word=(r["answers"][0] if r["answers"] else ""),
                    sentence=r["text"],
                    translation=r["translation"],
                    meaning=r["meaning"],
                    audio=(req.audio or "").strip(),
                    answers=r["answers"],
                )
            )

    if not deck_items:
        raise HTTPException(400, "没有解析出任何条目，请检查每行是否有英文句子或词条")

    pack_id = loader.next_custom_id("deck")
    name = req.name.strip() or f"导入 {pack_id}"
    note = req.note.strip() or ("原声精听听力包" if any(it.audio for it in deck_items) else "由文本导入生成")
    doc = Pack(
        id=pack_id,
        kind="deck",
        origin="custom",
        meta=PackMeta(book=req.book.strip() or "自定义", title=name, note=note),
        items=deck_items,
    )
    path = loader.save(doc)
    return {"id": pack_id, "name": name, "count": len(deck_items), "file": path.name}


class ImportJsonPacksIn(BaseModel):
    packs: list[dict] = Field(min_length=1, max_length=50)
    recordHistory: bool = True


@router.post("/packs/import-json")
def import_json_packs(req: ImportJsonPacksIn):
    """一键批量导入完整内容包 JSON（含原文、题目、作答、复盘与结构分析），落盘并热加载。"""
    imported: list[dict] = []
    for raw in req.packs:
        if not isinstance(raw, dict):
            continue
        data = dict(raw)
        if not data.get("id"):
            raise HTTPException(400, "内容包缺少有效的 id 字段")
        data["origin"] = "custom"
        try:
            doc = Pack.model_validate(data)
        except Exception as exc:
            raise HTTPException(400, f"内容包 {data.get('id')} 校验失败：{exc}") from exc

        exists = loader.get(doc.id) is not None
        loader.save(doc)
        imported.append(
            {
                "id": doc.id,
                "title": doc.meta.title or doc.id,
                "exists": exists,
                "hasReview": bool(doc.review),
                "hasGuide": bool(doc.guide),
                "historyRecorded": False,
            }
        )
    return {"ok": True, "count": len(imported), "imported": imported}


@router.delete("/packs/{pack_id}")
def delete_pack(pack_id: str):
    pack = loader.get(pack_id)
    if not pack:
        raise HTTPException(404, "内容包不存在")
    if pack.doc.origin != "custom":
        raise HTTPException(400, "内置内容包不能删除，请直接改 content/packs 下的文件")
    pack.path.unlink(missing_ok=True)
    loader.load_all(force=True)
    return {"ok": True}


class ExportPackIn(BaseModel):
    passage: dict = Field(default_factory=dict)
    questions: list[dict] = Field(default_factory=list)
    groups: list[dict] = Field(default_factory=list)
    attempt: dict | None = None
    analysisText: str = ""
    id: str = ""
    keepLexicon: bool = True
    recordHistory: bool = True
    dryRun: bool = False


class ExportPromptIn(BaseModel):
    passage: dict = Field(default_factory=dict)
    questions: list[dict] = Field(default_factory=list)
    groups: list[dict] = Field(default_factory=list)
    attempt: dict | None = None


class AnalysisIn(BaseModel):
    analysisText: str = Field(min_length=1, max_length=1_500_000)
    keepLexicon: bool = True
    dryRun: bool = False


@router.post("/packs/from-export")
def import_from_export(req: ExportPackIn):
    """从 ielts-practice-export 的单篇数据 + 可选 AI 复盘文本新建或更新精读内容包。"""
    try:
        return pack_importer.import_from_export(
            passage=req.passage,
            questions=req.questions,
            groups=req.groups,
            attempt=req.attempt,
            analysis_text=req.analysisText,
            pack_id_override=req.id,
            keep_lexicon=req.keepLexicon,
            record_history=req.recordHistory,
            dry_run=req.dryRun,
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.post("/packs/export-prompt")
def build_export_prompt(req: ExportPromptIn):
    """根据尚未入库的导出单篇数据，生成发给 AI 的复盘指令（含句序与高亮轨迹）。"""
    try:
        return pack_importer.build_prompt_from_export(
            passage=req.passage,
            questions=req.questions,
            groups=req.groups,
            attempt=req.attempt,
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.post("/packs/{pack_id}/analysis")
def update_pack_analysis(pack_id: str, req: AnalysisIn):
    """对站内已有精读内容包注入或更新 AI 复盘（review / guide / lexicon）。"""
    try:
        return pack_importer.apply_analysis_to_pack(
            pack_id=pack_id,
            analysis_text=req.analysisText,
            keep_lexicon=req.keepLexicon,
            dry_run=req.dryRun,
        )
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.get("/packs/{pack_id}/prompt")
def get_pack_prompt(pack_id: str):
    """生成已有内容包的 AI 复盘提示词。"""
    pack = loader.get(pack_id)
    if not pack:
        raise HTTPException(404, "内容包不存在")
    if pack.doc.kind != "reading":
        raise HTTPException(400, "只有精读篇目支持生成复盘提示词")
    return {
        "id": pack.id,
        "title": pack.doc.meta.title,
        "label": pack.doc.meta.label,
        "prompt": pack_importer.build_prompt_for_pack(pack.doc),
    }
