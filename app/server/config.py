"""运行期配置：路径与默认参数集中在这里，其他模块不再各自拼路径。

路径与密钥均可通过环境变量或本地 .env 文件覆盖（.env 已加入 .gitignore）：
  XIAOTOU_DATA_DIR      数据库与音频缓存目录（默认 server/data）
  XIAOTOU_CONTENT_DIR   内容包目录（默认 server/content）
  MIMO_API_KEY          小米 MiMo API Key（配置后自动启用 MiMo-V2.5-TTS）
  MIMO_BASE_URL         小米 MiMo 接口地址（默认 https://api.xiaomimimo.com/v1）
  XIAOTOU_TTS_PROVIDER  强制指定 TTS 提供商：mimo | edge（默认有 Key 用 mimo，否则 edge）
"""
from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent


def _load_dotenv() -> None:
    """轻量加载本地 .env，不引入第三方依赖，且不覆盖已存在的系统环境变量。"""
    for env_path in (BASE_DIR / ".env", BASE_DIR.parent.parent / ".env"):
        if not env_path.is_file():
            continue
        try:
            for raw_line in env_path.read_text(encoding="utf-8").splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                k = k.strip()
                v = v.strip().strip('"').strip("'")
                if k and k not in os.environ:
                    os.environ[k] = v
        except OSError:
            pass


_load_dotenv()

DATA_DIR = Path(os.getenv("XIAOTOU_DATA_DIR") or BASE_DIR / "data")
CONTENT_DIR = Path(os.getenv("XIAOTOU_CONTENT_DIR") or BASE_DIR / "content")
AUDIO_DIR = DATA_DIR / "audio"
UPLOAD_AUDIO_DIR = AUDIO_DIR / "uploads"
PACK_DIR = CONTENT_DIR / "packs"
DB_PATH = DATA_DIR / "app.db"
DICT_DB_PATH = Path(os.getenv("XIAOTOU_DICT_DB") or DATA_DIR / "ecdict.db")
CORE_DICT_PATH = Path(os.getenv("XIAOTOU_CORE_DICT") or DATA_DIR / "core_dict.json.gz")
SYNC_TOKEN = os.getenv("XIAOTOU_SYNC_TOKEN", "").strip()
WEB_DIST = BASE_DIR.parent / "web" / "dist"

MIMO_API_KEY = os.getenv("MIMO_API_KEY", "").strip()
MIMO_BASE_URL = (os.getenv("MIMO_BASE_URL") or "https://api.xiaomimimo.com/v1").strip().rstrip("/")
TTS_PROVIDER = (os.getenv("XIAOTOU_TTS_PROVIDER") or ("mimo" if MIMO_API_KEY else "edge")).strip().lower()

DEFAULT_VOICE = (
    os.getenv("XIAOTOU_DEFAULT_VOICE")
    or ("ielts-uk-f" if TTS_PROVIDER == "mimo" else "en-GB-SoniaNeural")
).strip()
DEFAULT_RATE = "+0%"          # 正常雅思语速；倍速由前端无损调节
TTS_CONCURRENCY = 4
TTS_MAX_CHARS = 600           # 单条合成上限，防止误传整篇文章
TTS_MAX_BATCH = 200
AUDIO_UPLOAD_MAX_BYTES = 50 * 1024 * 1024  # 50MB，足够单段剑雅完整音频

# 开发模式前端地址；生产同端口托管，不需要跨域
CORS_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"]

for _d in (DATA_DIR, AUDIO_DIR, UPLOAD_AUDIO_DIR, PACK_DIR):
    _d.mkdir(parents=True, exist_ok=True)
