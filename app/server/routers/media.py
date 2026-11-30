"""发音与原声：音色列表、按需合成（懒缓存）、批量预热、原声音频上传与投递。"""
from __future__ import annotations

import hashlib
import re
from pathlib import Path
from urllib.parse import unquote

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

import config
import db
import tts_service

router = APIRouter(tags=["media"])

RATE_RE = re.compile(r"^[+-]?\d{1,2}%$")
AUDIO_HEADERS = {"Cache-Control": "public, max-age=31536000, immutable"}
MIME_BY_EXT = {
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".mp4": "audio/mp4",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".webm": "audio/webm",
}
EXT_BY_MIME = {
    "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3",
    "audio/mp4": ".m4a",
    "audio/x-m4a": ".m4a",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/ogg": ".ogg",
    "audio/webm": ".webm",
}


def _check_voice(voice: str) -> str:
    if voice not in tts_service.VOICE_IDS:
        raise HTTPException(400, f"未知音色：{voice}")
    return voice


def _check_rate(rate: str) -> str:
    if not RATE_RE.fullmatch(rate):
        raise HTTPException(400, "语速格式应为 -10% ~ +10%")
    return rate


@router.get("/voices")
def list_voices():
    return {
        "default": tts_service.DEFAULT_VOICE,
        "rate": tts_service.DEFAULT_RATE,
        "provider": tts_service.active_provider(tts_service.DEFAULT_VOICE),
        "mimoEnabled": bool(config.MIMO_API_KEY),
        "items": tts_service.VOICES,
    }


@router.post("/audio/upload")
async def upload_audio(
    request: Request,
    filename: str = Query(default="", description="原始文件名，用于保留扩展名"),
):
    """上传真题原声音频（原始二进制 body，免 python-multipart），返回可长期复用的 URL。"""
    raw = await request.body()
    if not raw:
        raise HTTPException(400, "音频内容为空")
    if len(raw) > config.AUDIO_UPLOAD_MAX_BYTES:
        raise HTTPException(413, "单个音频文件不能超过 50MB")

    raw_name = unquote(filename or request.headers.get("x-filename", "")).strip()
    ext = Path(raw_name).suffix.lower() if raw_name else ""
    ct = (request.headers.get("content-type") or "").split(";")[0].strip().lower()
    if ext not in MIME_BY_EXT:
        ext = EXT_BY_MIME.get(ct, ".mp3")

    digest = hashlib.sha256(raw).hexdigest()[:24]
    stored_name = f"{digest}{ext}"
    dest = config.UPLOAD_AUDIO_DIR / stored_name
    if not dest.exists():
        tmp = config.UPLOAD_AUDIO_DIR / f"{stored_name}.part"
        tmp.write_bytes(raw)
        tmp.replace(dest)

    return {
        "url": f"/api/audio/uploads/{stored_name}",
        "key": f"uploads/{stored_name}",
        "size": len(raw),
        "contentType": MIME_BY_EXT.get(ext, "audio/mpeg"),
    }


@router.get("/audio/{name:path}")
def get_audio(name: str):
    path = db.audio_path(name)
    if not path:
        raise HTTPException(404, "音频不存在")
    media_type = MIME_BY_EXT.get(path.suffix.lower(), "audio/mpeg")
    return FileResponse(path, media_type=media_type, headers=AUDIO_HEADERS)


@router.get("/tts/audio")
async def tts_audio(
    text: str = Query(..., min_length=1, max_length=config.TTS_MAX_CHARS),
    voice: str = Query(default=tts_service.DEFAULT_VOICE),
    rate: str = Query(default=tts_service.DEFAULT_RATE),
):
    """直接返回 mp3。缓存命中时几乎没有延迟；未命中时实时合成并持久化缓存。"""
    _check_voice(voice)
    _check_rate(rate)
    name = await tts_service.synthesize(text, voice, rate)
    if not name:
        raise HTTPException(503, "语音生成失败，请稍后重试")
    return FileResponse(config.AUDIO_DIR / name, media_type="audio/mpeg", headers=AUDIO_HEADERS)


class TTSReq(BaseModel):
    text: str = Field(min_length=1, max_length=config.TTS_MAX_CHARS)
    voice: str = tts_service.DEFAULT_VOICE


@router.post("/tts")
async def make_tts(req: TTSReq):
    name = await tts_service.synthesize(req.text, _check_voice(req.voice))
    if not name:
        raise HTTPException(503, "语音生成失败，请稍后重试")
    return {"url": f"/api/audio/{name}"}


class BatchReq(BaseModel):
    texts: list[str] = Field(min_length=1, max_length=config.TTS_MAX_BATCH)
    voice: str = tts_service.DEFAULT_VOICE


@router.post("/tts/batch")
async def batch_tts(req: BatchReq):
    """预生成。练习前调一次，之后播放就没有等待。"""
    voice = _check_voice(req.voice)
    texts = [t.strip() for t in req.texts if t and t.strip()][: config.TTS_MAX_BATCH]
    for t in texts:
        if len(t) > config.TTS_MAX_CHARS:
            raise HTTPException(400, f"文本过长：{t[:30]}…")
    stat = await tts_service.prepare(texts, voice)
    items = []
    for t in texts:
        name = tts_service.cached(t, voice) or tts_service.cached(t, voice, provider="edge")
        items.append({"text": t, "ok": bool(name),
                      "url": f"/api/audio/{name}" if name else ""})
    return {"items": items, **stat}
