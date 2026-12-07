# МВВТ Unified Command Center v6.0

Україномовна аналітична платформа для ДМВВТ: DataPort · PortSecurity · Ops-Reporting · NeedsList
(+ резервні модулі VesselTraffic AI та EcoPort Monitor). Статичний сайт без збірки — працює на GitHub Pages
і при подвійному кліку на `index.html` (датасет вбудовано в `assets/js/data.js`, жодних CORS-запитів).

## Можливості
- 7 панелей: дашборд директора, реєстр, ТЕА та ПММ (K_авт, НЗ, симулятор), стійкість НАНУ + теорія ігор (Вальд/Гурвіц, стрес-тести),
  безпека ОСПС, крос-матриця «Порти × Системи», Prozorro + NeedsList.
- Перемикач версій v1.0–v6.0 (відкриває відповідні вкладки та системи), світла/темна тема, щільність таблиць, згортання блоків і меню.
- Таблиці: пошук, швидкі фільтри за ризиком, фільтри по колонках (список/діапазон), сортування, вибір колонок, пагінація, CSV, збереження стану.
- Палітра команд `Ctrl+K`, `/` — пошук у таблиці, `Alt+1…7` — вкладки, експорт звіту Word (.doc), друк.
- Motion (motion.dev) — появи блоків; anime.js — лічильники KPI та смуги; Chart.js зі shadcn-токенами — графіки.

## Запуск
Відкрийте `index.html` або `python -m http.server` → http://localhost:8000.

## Публікація на GitHub Pages
```bash
git init && git add . && git commit -m "МВВТ Command Center v6.0"
git branch -M main && git remote add origin https://github.com/<org>/<repo>.git && git push -u origin main
```
Settings → Pages → Source: **GitHub Actions** (workflow `pages.yml`) або «Deploy from a branch → main / root».

## Дані
`data/unified.json` — еталонний набір. `python scripts/aggregate.py [--live]` перераховує K_авт, світлофор, ентропію, HHI, R_НАНУ
і регенерує `assets/js/data.js`. `--live` намагається прочитати `data/latest.json` з репозиторіїв модулів (формат див. у скрипті).
Workflow `aggregate.yml` робить це кожні 6 годин.

© О. Акімов & Наукова група НАН України, 2026 · MIT
