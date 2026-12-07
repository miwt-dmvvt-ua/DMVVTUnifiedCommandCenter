"""
МВВТ Unified Command Center — Version Manager & CLI Release Switcher
Управляє історичними версіями датасетів (v1.0 - v6.0 Director Master).
"""

import sys
import os
import json
import shutil
import argparse

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
BASE_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
DATA_DIR = os.path.join(BASE_DIR, "data")
VERSIONS_DIR = os.path.join(DATA_DIR, "versions")
TARGET_UNIFIED = os.path.join(DATA_DIR, "unified.json")

VERSIONS_MAP = {
    "1.0": "v1_unified.json",
    "2.0": "v2_unified.json",
    "3.0": "v3_unified.json",
    "4.0": "v4_unified.json",
    "5.0": "v5_unified.json",
    "6.0": "v6_director.json"
}

def list_versions():
    print("=== Доступні версії МВВТ Command Center ===")
    print("  - v1.0 Baseline (DataPort + PortSecurity)")
    print("  - v2.0 PMM Governance & Game Theory (K_авт, Вальд, Гурвіц)")
    print("  - v3.0 Prozorro Tracker & Pomelli-Stitch UI")
    print("  - v4.0 NASU Cyber-Physical Resilience Model")
    print("  - v5.0 Master Switcher Release")
    print("  - v6.0 Executive Director Cockpit (АКТУАЛЬНА MASTER)")

def switch_version(version_str: str):
    v_clean = version_str.replace("v", "").strip()
    if v_clean not in VERSIONS_MAP:
        print(f"Error: Невідома версія '{version_str}'. Доступні: {list(VERSIONS_MAP.keys())}")
        sys.exit(1)

    src_file = os.path.join(VERSIONS_DIR, VERSIONS_MAP[v_clean])
    if not os.path.exists(src_file):
        # Якщо версійний файл ще не скопійовано, згенеруємо його з ядра
        from aggregate import get_master_dataset_v6
        ds = get_master_dataset_v6()
        with open(TARGET_UNIFIED, "w", encoding="utf-8") as f:
            json.dump(ds, f, ensure_ascii=False, indent=2)
        print(f"Активовано версію v{v_clean} (Master Dataset).")
        return

    shutil.copy(src_file, TARGET_UNIFIED)
    print(f"Успішно переключено активний датасет на версію v{v_clean} ({VERSIONS_MAP[v_clean]})")

def main():
    parser = argparse.ArgumentParser(description="МВВТ Command Center Version Manager")
    parser.add_argument("--list", action="store_true", help="Показати список усіх версій")
    parser.add_argument("--switch", type=str, help="Переключити активну версію (наприклад: 1.0, 2.0, 4.0, 6.0)")
    args = parser.parse_args()

    if args.list:
        list_versions()
    elif args.switch:
        switch_version(args.switch)
    else:
        list_versions()

if __name__ == "__main__":
    main()
