"""多引擎 TTS 合成与持久化磁盘缓存（优先 MiMo-V2.5-TTS，Edge Neural 自动兜底）。

缓存文件名与 Cloudflare Worker R2 完全统一：
  sha256(f"v2|{provider}|{voice}|{rate}|{cleaned_text}")[:24] + ".mp3"

因此同一句只在首次听写时合成一次，之后永久 0 延迟复用，改词或换音色自动产生新缓存。
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import logging
import re
import urllib.error
import urllib.request

import edge_tts

import config

log = logging.getLogger("tts")

DEFAULT_VOICE = config.DEFAULT_VOICE
DEFAULT_RATE = config.DEFAULT_RATE
CONCURRENCY = config.TTS_CONCURRENCY

# ── 雅思口音预设（与 Cloudflare Worker / 前端保持同一套 ID） ──────────────────

IELTS_VOICES = [
    {
        "id": "ielts-uk-f",
        "label": "英音女声 · 雅思讲座",
        "lang": "en-GB",
        "accent": "UK",
        "mimo_model": "mimo-v2.5-tts",
        "mimo_voice": "Chloe",
        "sentence_prompt": (
            "Speak in natural standard British English (RP accent) like a female IELTS Listening speaker. "
            "Use natural connected speech, weak forms, authentic sentence stress, and brief pauses at punctuation. "
            "Steady moderate exam pace, warm and clear, never robotic. "
            "Read the assistant text verbatim without adding, changing, or omitting any word."
        ),
        "word_prompt": (
            "Pronounce this English word or short phrase clearly in standard British English (RP accent) "
            "like an Oxford dictionary narrator. Natural, crisp, no extra words."
        ),
        "edge_fallback": "en-GB-SoniaNeural",
    },
    {
        "id": "ielts-uk-m",
        "label": "英音男声 · 雅思对话",
        "lang": "en-GB",
        "accent": "UK",
        "mimo_model": "mimo-v2.5-tts",
        "mimo_voice": "Dean",
        "sentence_prompt": (
            "Speak in natural standard British English (RP accent) like a male IELTS Listening speaker. "
            "Conversational yet clear articulation, natural linking and rhythm, brief natural pauses at clauses. "
            "Read the assistant text verbatim without adding, changing, or omitting any word."
        ),
        "word_prompt": (
            "Pronounce this English word or short phrase clearly in standard British English (RP accent) "
            "with a steady male voice. Natural, crisp, no extra words."
        ),
        "edge_fallback": "en-GB-RyanNeural",
    },
    {
        "id": "ielts-au-f",
        "label": "澳音女声 · 雅思场景",
        "lang": "en-AU",
        "accent": "AU",
        "mimo_model": "mimo-v2.5-tts-voicedesign",
        "mimo_voice": "",
        "sentence_prompt": (
            "A friendly Australian female speaker in her late 20s recording an IELTS Listening exam track. "
            "Authentic mild Australian English accent, natural connected speech, relaxed yet clear conversational pacing. "
            "Read the assistant text verbatim without adding, changing, or omitting any word."
        ),
        "word_prompt": (
            "A friendly Australian female speaker pronouncing this single English word or short phrase clearly "
            "in natural Australian English. Crisp, no extra words."
        ),
        "edge_fallback": "en-AU-NatashaNeural",
    },
    {
        "id": "ielts-us-m",
        "label": "北美男声 · 雅思学术",
        "lang": "en-US",
        "accent": "US",
        "mimo_model": "mimo-v2.5-tts",
        "mimo_voice": "Milo",
        "sentence_prompt": (
            "Speak in natural North American English like a university tutor in an IELTS Listening Part 3 discussion. "
            "Natural connected speech, smooth phrasing, authentic intonation and steady pacing. "
            "Read the assistant text verbatim without adding, changing, or omitting any word."
        ),
        "word_prompt": (
            "Pronounce this English word or short phrase clearly in natural North American English. "
            "Crisp, no extra words."
        ),
        "edge_fallback": "en-GB-ThomasNeural",
    },
]

LEGACY_EDGE_VOICES = [
    {"id": "en-GB-SoniaNeural", "label": "英音女声 Sonia（Edge）", "lang": "en-GB", "accent": "UK"},
    {"id": "en-GB-LibbyNeural", "label": "英音女声 Libby（Edge）", "lang": "en-GB", "accent": "UK"},
    {"id": "en-GB-MaisieNeural", "label": "英音女声 Maisie（Edge）", "lang": "en-GB", "accent": "UK"},
    {"id": "en-GB-RyanNeural", "label": "英音男声 Ryan（Edge）", "lang": "en-GB", "accent": "UK"},
    {"id": "en-GB-ThomasNeural", "label": "英音男声 Thomas（Edge）", "lang": "en-GB", "accent": "UK"},
    {"id": "en-AU-NatashaNeural", "label": "澳音女声 Natasha（Edge）", "lang": "en-AU", "accent": "AU"},
    {"id": "en-AU-WilliamNeural", "label": "澳音男声 William（Edge）", "lang": "en-AU", "accent": "AU"},
]

IELTS_VOICE_MAP = {v["id"]: v for v in IELTS_VOICES}
LEGACY_EDGE_IDS = {v["id"] for v in LEGACY_EDGE_VOICES}

# 公开列表：优先展示雅思预设，保留旧 Edge 音色兼容
VOICES = [
    {"id": v["id"], "label": v["label"], "lang": v["lang"], "accent": v["accent"]}
    for v in IELTS_VOICES
] + LEGACY_EDGE_VOICES

VOICE_IDS = {v["id"] for v in VOICES}


def active_provider(voice: str = DEFAULT_VOICE) -> str:
    """确定某音色实际使用的合成引擎。"""
    if voice in LEGACY_EDGE_IDS:
        return "edge"
    if config.TTS_PROVIDER == "mimo" and config.MIMO_API_KEY:
        return "mimo"
    return "edge"


def clean_text(text: str) -> str:
    """合成前轻量清洗：去挖空占位花括号、规范破折号与多余空白。"""
    s = (text or "").strip()
    s = re.sub(r"\{\{([^}]*)\}\}", r"\1", s)
    s = s.replace("\u2014", " — ").replace("\u2013", " - ")
    s = re.sub(r"\s+", " ", s).strip()
    return s


def _is_short_word(text: str) -> bool:
    words = re.findall(r"[A-Za-z0-9'’-]+", text)
    return len(words) <= 3 and not re.search(r"[.!?,;:]", text)


def _normalize_rate(rate: str) -> str:
    r = (rate or DEFAULT_RATE).strip()
    if r == "0%":
        return "+0%"
    return r


def cache_name(
    text: str,
    voice: str = DEFAULT_VOICE,
    rate: str = DEFAULT_RATE,
    provider: str | None = None,
) -> str:
    prov = provider or active_provider(voice)
    cleaned = clean_text(text)
    norm_rate = _normalize_rate(rate)
    raw = f"v2|{prov}|{voice}|{norm_rate}|{cleaned}".encode("utf-8")
    key = hashlib.sha256(raw).hexdigest()[:24]
    return f"{key}.mp3"


def cached(
    text: str,
    voice: str = DEFAULT_VOICE,
    rate: str = DEFAULT_RATE,
    provider: str | None = None,
) -> str | None:
    name = cache_name(text, voice, rate, provider=provider)
    p = config.AUDIO_DIR / name
    return name if p.exists() and p.stat().st_size > 1024 else None


def _mimo_request_sync(text: str, profile: dict) -> bytes:
    """同步调用小米 MiMo-V2.5-TTS OpenAI 兼容接口，返回 mp3 字节。"""
    is_word = _is_short_word(text)
    prompt = profile["word_prompt"] if is_word else profile["sentence_prompt"]
    audio_cfg: dict = {"format": "mp3"}
    if profile.get("mimo_voice"):
        audio_cfg["voice"] = profile["mimo_voice"]

    payload = {
        "model": profile["mimo_model"],
        "messages": [
            {"role": "user", "content": prompt},
            {"role": "assistant", "content": text},
        ],
        "audio": audio_cfg,
    }
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    url = f"{config.MIMO_BASE_URL}/chat/completions"
    req = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {config.MIMO_API_KEY}",
        },
    )
    with urllib.request.urlopen(req, timeout=35) as resp:
        body = json.loads(resp.read().decode("utf-8"))
    choices = body.get("choices") or []
    if not choices:
        raise RuntimeError("MiMo response missing choices")
    audio_data = ((choices[0].get("message") or {}).get("audio") or {}).get("data") or ""
    if not audio_data:
        raise RuntimeError("MiMo response missing audio.data")
    audio_bytes = base64.b64decode(audio_data)
    if len(audio_bytes) <= 1024:
        raise RuntimeError(f"MiMo audio too small: {len(audio_bytes)} bytes")
    return audio_bytes


async def _synthesize_mimo(text: str, voice: str, rate: str) -> str | None:
    profile = IELTS_VOICE_MAP.get(voice) or IELTS_VOICES[0]
    name = cache_name(text, voice, rate, provider="mimo")
    path = config.AUDIO_DIR / name
    if path.exists() and path.stat().st_size > 1024:
        return name
    tmp = config.AUDIO_DIR / (name + ".part")

    for attempt in range(2):
        try:
            audio_bytes = await asyncio.to_thread(_mimo_request_sync, text, profile)
            tmp.write_bytes(audio_bytes)
            if tmp.exists() and tmp.stat().st_size > 1024:
                tmp.replace(path)
                return name
        except (urllib.error.URLError, urllib.error.HTTPError, RuntimeError, OSError, ValueError) as exc:
            log.warning("mimo tts failed (%s/%s) %s: %s", attempt + 1, 2, name, exc)
            if attempt == 0:
                await asyncio.sleep(0.8)
        finally:
            if tmp.exists() and not path.exists():
                try:
                    tmp.unlink()
                except OSError:
                    pass
    return None


async def _synthesize_edge(text: str, voice: str, rate: str) -> str | None:
    edge_voice = IELTS_VOICE_MAP[voice]["edge_fallback"] if voice in IELTS_VOICE_MAP else voice
    norm_rate = _normalize_rate(rate)
    name = cache_name(text, voice, norm_rate, provider="edge")
    path = config.AUDIO_DIR / name
    if path.exists() and path.stat().st_size > 1024:
        return name
    tmp = config.AUDIO_DIR / (name + ".part")

    for attempt in range(3):
        try:
            await edge_tts.Communicate(text, edge_voice, rate=norm_rate).save(str(tmp))
            if tmp.exists() and tmp.stat().st_size > 1024:
                tmp.replace(path)
                return name
        except Exception as exc:  # 网络抖动 / 接口限流
            log.warning("edge tts failed (%s/%s) %s: %s", attempt + 1, 3, name, exc)
            await asyncio.sleep(1.0 * (attempt + 1))
        finally:
            if tmp.exists() and not path.exists():
                try:
                    tmp.unlink()
                except OSError:
                    pass
    return None


async def synthesize(text: str, voice: str = DEFAULT_VOICE, rate: str = DEFAULT_RATE) -> str | None:
    """生成（或复用）音频，返回文件名；优先 MiMo-V2.5-TTS，失败自动降级 Edge。"""
    cleaned = clean_text(text)
    if not cleaned:
        return None
    norm_rate = _normalize_rate(rate)
    prov = active_provider(voice)

    if prov == "mimo":
        hit = cached(cleaned, voice, norm_rate, provider="mimo")
        if hit:
            return hit
        name = await _synthesize_mimo(cleaned, voice, norm_rate)
        if name:
            return name
        log.warning("mimo tts unavailable for %s, falling back to edge-tts", voice)

    return await _synthesize_edge(cleaned, voice, norm_rate)


async def prepare(
    texts: list[str],
    voice: str = DEFAULT_VOICE,
    rate: str = DEFAULT_RATE,
    on_done=None,
) -> dict:
    """并发预生成一批文本。on_done(done, total, failed) 用于上报进度。"""
    todo = [t for t in dict.fromkeys(clean_text(t) for t in texts) if t]
    total, done, failed = len(todo), 0, 0
    sem = asyncio.Semaphore(CONCURRENCY)

    async def one(text: str) -> bool:
        nonlocal done, failed
        async with sem:
            name = await synthesize(text, voice, rate)
            done += 1
            if not name:
                failed += 1
            if on_done:
                on_done(done, total, failed)
            return bool(name)

    results = await asyncio.gather(*(one(t) for t in todo)) if todo else []
    return {
        "total": total,
        "done": done,
        "failed": failed,
        "ok": sum(1 for r in results if r),
    }
