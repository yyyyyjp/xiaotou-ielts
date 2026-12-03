import json
import subprocess
import sys
from pathlib import Path

# Repo root is parent of .agents/
REPO_ROOT = Path(__file__).resolve().parents[2]

CODE_PREFIXES = (
    "app/web/src/",
    "app/server/routers/",
    "app/server/services/",
    "app/server/main.py",
    "app/server/config.py",
    "app/cloud/src/",
)

DOC_FILES = {
    "README.md",
    "app/cloud/README.md",
    "docs/AI.md",
}


def main() -> None:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        print("{}")
        return

    # Only check on normal completion, and never loop if Stop hook already continued once
    if payload.get("terminationReason") != "NO_TOOL_CALL" or payload.get("continuationActive"):
        print("{}")
        return

    try:
        res = subprocess.run(
            ["git", "status", "--porcelain"],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            timeout=5,
        )
        if res.returncode != 0:
            print("{}")
            return
    except Exception:
        print("{}")
        return

    changed_code: list[str] = []
    changed_docs: list[str] = []

    for raw_line in res.stdout.splitlines():
        if len(raw_line) < 4:
            continue
        path = raw_line[3:].strip().strip('"')
        if " -> " in path:
            path = path.split(" -> ", 1)[1].strip().strip('"')
        norm = path.replace("\\", "/")

        if norm in DOC_FILES:
            changed_docs.append(norm)
        elif any(norm.startswith(p) or norm == p for p in CODE_PREFIXES):
            changed_code.append(norm)

    if changed_code and not changed_docs:
        sample = ", ".join(changed_code[:4])
        if len(changed_code) > 4:
            sample += f" 等共 {len(changed_code)} 个文件"
        reason = (
            f"检测到网页/功能代码已修改（{sample}），但说明文档（README.md / app/cloud/README.md / docs/AI.md）"
            "尚未在本次变更中同步更新。请检查并更新受影响的说明文档，或确认无需更新后结束。"
        )
        print(json.dumps({"decision": "continue", "reason": reason}, ensure_ascii=False))
        return

    print("{}")


if __name__ == "__main__":
    main()
