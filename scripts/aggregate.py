#!/usr/bin/env python3
"""МВВТ Unified Command Center — агрегатор даних.

Що робить:
  1. Читає data/unified.json (еталонний набір даних).
  2. (необов'язково, --live) підтягує свіжі показники з GitHub-модулів
     DataPort / PortSecurity / Ops-Reporting / NeedsList — безпечно, з тайм-аутами.
  3. Перераховує похідні величини: K_авт, Z_опер, світлофор ризиків ПММ,
     ентропію Шеннона, HHI, критерії Вальда/Гурвіца, індекс R_НАНУ.
  4. Записує data/unified.json та assets/js/data.js (вбудований набір даних,
     що працює без fetch/CORS — і на GitHub Pages, і при відкритті файлу з диска).

Запуск:  python scripts/aggregate.py [--live] [--alpha 0.6]
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "unified.json"
DATA_JS = ROOT / "assets" / "js" / "data.js"

CRITICAL_SAR = re.compile(r"МПРС|Держгідро")


def k_avt(z_phys: float, c_max_week: float) -> float:
    """K_авт = Z_фіз / (max(C_тижн) / 7); захист від ділення на нуль."""
    daily = c_max_week / 7 if c_max_week and c_max_week > 0 else 0
    return z_phys / daily if daily else 0.0


def fuel_tier(f: dict) -> str:
    k = k_avt(f["zPhys"], f["cMaxWeek"])
    threshold = 10 if CRITICAL_SAR.search(f["name"]) else 7
    if k < threshold or f["contractPct"] == 0 or f["voucherDays"] <= 14:
        return "critical"
    if k <= 14:
        return "high"
    if k <= 30 or f["contractPct"] < 50:
        return "moderate"
    return "normal"


def shannon_hhi(weights: list[float]) -> tuple[float, float, float]:
    total = sum(weights) or 1.0
    p = [w / total for w in weights if w > 0]
    h = -sum(x * math.log2(x) for x in p)
    h_max = math.log2(len(p)) if len(p) > 1 else 1.0
    return round(h, 3), round(h / h_max * 100, 1), round(sum(x * x for x in p) * 10000)


def hurwicz(e: list[float], alpha: float) -> float:
    return alpha * max(e) + (1 - alpha) * min(e)


def nanu_dims(nanu: dict, active: list[str] | None = None) -> list[float]:
    dims = list(nanu["base"])
    for s in nanu["stress"]:
        if active and s["id"] in active:
            for idx, delta in s["delta"].items():
                dims[int(idx)] += delta
    return [round(max(25.0, min(100.0, v)), 1) for v in dims]


def fetch_json(url: str, timeout: int = 8):
    try:
        req = Request(url, headers={"User-Agent": "mvvt-command-center/6.0"})
        with urlopen(req, timeout=timeout) as r:  # noqa: S310 — лише https raw.githubusercontent.com
            return json.loads(r.read().decode("utf-8"))
    except (HTTPError, URLError, TimeoutError, ValueError) as exc:
        print(f"  ! {url}: {exc}", file=sys.stderr)
        return None


def pull_live(data: dict) -> int:
    """Оновлює записи реєстру з GitHub-модулів, якщо вони публікують data/latest.json
    у форматі {"items": [{"id": ..., "value": ..., "tech_readiness_pct": ..., "risk_weight": ...}]}."""
    modules = [s for s in data["sources"] if s.get("enabled")]
    urls = {s["id"]: f"https://raw.githubusercontent.com/{s['repo']}/main/data/latest.json" for s in modules}
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = dict(zip(urls, pool.map(fetch_json, urls.values())))
    index = {r["id"]: r for r in data["registry"]}
    updated = 0
    for payload in results.values():
        for item in (payload or {}).get("items", []):
            row = index.get(item.get("id"))
            if not row:
                continue
            for key in ("value", "displayValue", "tech_readiness_pct", "risk_weight"):
                if key in item:
                    row[key] = item[key]
            updated += 1
    return updated


def derive(data: dict, alpha: float) -> dict:
    for f in data["fuel"]:
        f["kAvt"] = round(k_avt(f["zPhys"], f["cMaxWeek"]), 1)
        f["zOper"] = round(max(0.0, f["zPhys"] - f["nz"]), 1)
        f["tier"] = fuel_tier(f)

    reg = data["registry"]
    h, h_norm, hhi = shannon_hhi([r["risk_weight"] for r in reg])
    dims = nanu_dims(data["nanu"])
    strategies = []
    for s in data["game"]:
        e = [s["e1"], s["e2"], s["e3"]]
        strategies.append({"id": s["id"], "wald": min(e), "hurwicz": round(hurwicz(e, alpha), 1)})
    best = max(strategies, key=lambda x: x["hurwicz"])
    covers = [t["coverage_pct"] for t in data["prozorro"]]
    data["analytics"] = {
        "tea_avg_pct": round(sum(r["tech_readiness_pct"] for r in reg) / len(reg), 1),
        "k_avt_avg_days": round(sum(f["kAvt"] for f in data["fuel"]) / len(data["fuel"]), 1),
        "shannon_bits": h,
        "shannon_norm_pct": h_norm,
        "hhi": hhi,
        "r_nasu_pct": round(sum(dims) / len(dims), 1),
        "hurwicz_alpha": alpha,
        "game": strategies,
        "recommended_strategy": best["id"],
        "prozorro_total_mln_uah": round(sum(t["budget_mln"] for t in data["prozorro"]), 2),
        "prozorro_avg_coverage_pct": round(sum(covers) / len(covers), 1),
        "critical_objects": sum(1 for r in reg if r["riskLevel"] == "critical"),
    }
    return data


def write_outputs(data: dict) -> None:
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    DATA_JS.write_text(
        "/* Автогенерація: scripts/aggregate.py. Не редагуйте вручну. */\n"
        f"window.MVVT_DATA = {payload};\n",
        encoding="utf-8",
    )


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--live", action="store_true", help="підтягнути дані з GitHub-модулів")
    ap.add_argument("--alpha", type=float, default=0.6, help="коефіцієнт оптимізму Гурвіца (0..1)")
    args = ap.parse_args()
    data = json.loads(DATA.read_text(encoding="utf-8"))
    if args.live:
        print(f"Оновлено записів з GitHub: {pull_live(data)}")
    data["meta"]["release_date"] = date.today().isoformat()
    write_outputs(derive(data, max(0.0, min(1.0, args.alpha))))
    a = data["analytics"]
    print(f"OK · R_НАНУ={a['r_nasu_pct']}% · ТЕА={a['tea_avg_pct']}% · K_авт={a['k_avt_avg_days']} діб · "
          f"H={a['shannon_bits']} біт · HHI={a['hhi']} · стратегія {a['recommended_strategy']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
