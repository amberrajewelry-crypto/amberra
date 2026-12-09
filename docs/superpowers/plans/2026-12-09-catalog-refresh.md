# Обновление каталога Amberra: фото, названия, цены — план

**Цель:** заменить фото, названия и цены изделий так, чтобы Airtable, страницы товаров, каталог и оплата показывали одно и то же, без 404 и без старых картинок из кэша.

**Схема:** Airtable — источник. Правки пишутся в Airtable (MCP), затем снимок data/products.json пересобирается
(SYNC_AIRTABLE через mcp2rest + mock-fetch, токен не читаем), сайт собирается из снимка, деплой через PR.

**Инструменты:** Airtable MCP (base apprPtQw98iLfe0rF, table tblg9KjmXRv9u0dzv), scripts/photo-norm.py,
scripts/generate-products.js (rec-сопоставление), vercel.json (301), Playwright.

---

### Задача 1. Приём материалов
- [ ] Владимир присылает фото (папка или файлы) и список: текущее название (или ссылка на товар) → новое название → цена $.
- [ ] Свести в таблицу scratchpad/intake.csv: rec, id, старое имя, новое имя, старая цена, новая цена, файлы фото.
- [ ] Всё, что не сопоставилось однозначно, — вопросом Владимиру, не угадывать.

### Задача 2. Бэкап
- [ ] Airtable целиком → ~/amberra-backups/airtable-products-<дата-время>.json
- [ ] data/products.json → ~/amberra-backups/products-snapshot-<дата-время>.json

### Задача 3. Фото
- [ ] Каждое фото: новое уникальное имя (кэш /images 1 год), images/<кат>/<slug>-<n>.webp (cwebp -q 82).
- [ ] python3 scripts/photo-norm.py images/<кат>/<файл>.webp → <файл>-m.webp + data/img-norm.json.
- [ ] Изделие НЕ перерисовывать нейросетью; только вырез фона, масштаб, свет. Сверить форму с оригиналом.
- [ ] Просмотреть контактный лист всех вырезов глазами; брак — вернуть Владимиру.

### Задача 4. Airtable
- [ ] update_records_for_table пачками: Name, Price, Image (https://www.amberrajewelry.com/images/...).
- [ ] Перечитать таблицу, сверить с intake.csv: 0 расхождений.

### Задача 5. Снимок и страницы
- [ ] mcp2rest → AIRTABLE_PAT=mock SYNC_AIRTABLE=1 node -r mock-fetch.cjs scripts/generate-products.js.
- [ ] id сохраняются по rec (корзины и оплата не ломаются) — проверить: множество id до/после совпадает.
- [ ] Галереи imgs: новые фото первыми, старые убрать, если Владимир заменил ракурс.

### Задача 6. Переименования → 301
- [ ] Для каждого нового slug: в vercel.json redirect /products/<старый> → /products/<новый> (permanent).
- [ ] Удалить старые products/<старый>.html; sitemap пересобирается сборкой.

### Задача 7. Проверка
- [ ] Сборка buildCommand без ошибок; node scripts/predeploy-check.mjs чисто; imgchk 0 битых.
- [ ] curl: все /products/<slug> = 200, все старые slug = 308/301 → новый.
- [ ] Playwright 390/1440: /shop, категории, 3 изменённых товара — 0 битых картинок, 0 ошибок.
- [ ] Цена в карточке = цена на странице = цена в api/create-payment (PRICE_BY_ID из снимка).

### Задача 8. Деплой
- [ ] Ветка feat/catalog-refresh-<дата>, коммит, PR, зелёное превью.
- [ ] Merge по команде «вливай»; проверка живого сайта; URL отката в отчёте.
