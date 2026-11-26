"""Write services/api/openapi.json (the source of truth for frontend types, §2)."""

import json
from pathlib import Path

from app.config import Settings
from app.main import create_app

if __name__ == "__main__":
    spec = create_app(Settings()).openapi()
    out = Path(__file__).resolve().parents[1] / "openapi.json"
    out.write_text(json.dumps(spec, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {out} ({len(spec['paths'])} paths)")
