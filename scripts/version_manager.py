#!/usr/bin/env python3
"""Перегляд версій платформи: python scripts/version_manager.py --list"""
import json, sys
from pathlib import Path
d = json.loads((Path(__file__).resolve().parent.parent / "data" / "unified.json").read_text(encoding="utf-8"))
for v in d["versions"]:
    print(f"{v['id']:5} {v['badge']}\n      вкладки: {', '.join(v['tabs'])}\n      системи: {', '.join(v['systems'])}")
