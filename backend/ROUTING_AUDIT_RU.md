# Аудит маршрутизации Samo — 20 ноября 2026

Исходный OpenAPI: 101 бизнес REST, 1 платёжный webhook, 2 health; WebSocket нет.
Наличие маршрута не означает полноту функции. Проверены router, schemas, сервисы,
worker, модели, миграции 0001–0017, API_GUIDE_RU и существующие тесты.

| Компонент / файлы в src/samo | До изменений | Проблема | Решение | Приоритет |
|---|---|---|---|---|
| modules/transport/directions.py | Настоящий async OSRM Route, lon/lat, проверка GeoJSON | Нет Table/Trip/Nearest, повторов и metadata | Расширить существующий адаптер | P0 |
| core/config.py; main.py; modules/planning/worker.py | Отдельные walking/driving URL, pooled httpx, timeout 5 s | Профиль в URL зашит; нет лимита нагрузки | Настраиваемый профиль, bounded retries/concurrency/cache | P0 |
| modules/planning/generator.py | Каталог БД, один timed visit/day; остальные без времени | Нет дорожной матрицы, порядка, межточечного времени | Matrix + bounded scheduling, сохранять неопределённость | P0 |
| modules/planning/generator.py:assign_visits | Не использует ни дороги, ни прямую линию для переходов | Нельзя обещать полный дневной план | Планировать несколько посещений только с подтверждёнными окнами и routing | P0 |
| modules/places/repository.py | PostGIS ST_DWithin/ST_Distance, индекс geography; POI из БД | Порядок по прямой, не по дороге | Ограниченная выборка + Table; отдельные поля расстояний | P0 |
| modules/places/recommendations.py | SQL preferences, dish, exclusions, source, cost | Нет travel time; неизвестна текущая доступность | Явный opt-in дорожного ранжирования; известные закрытия исключать | P0 |
| modules/transport/intercity.py; rail.py | Отдельные published/recurring/demo расписания | Нет live booking/inventory | Сохранить; OSRM не заменяет поезд/самолёт | P0 |
| modules/trips/replan_schedule.py | Delay проверяет Route между timed stops | HTTP внутри открытой read transaction; фиксированный час buffer | Снимки данных до HTTP; матрица; проверка фиксированных обязательств | P0 |
| modules/trips/replan_generator.py | Замена skipped stop с предупреждением | Дороги нового места не проверяются | Проверять соседние timed stops, блокировать невозможные proposals | P0 |
| modules/trips/replan.py | Версии, proposal/apply, idempotency | Не менять без подтверждения | Сохранить существующий механизм | P0 |
| modules/platform/router.py | /config feature flags | Нет конфигурации карты | Публичный стиль и attribution без proxy | P0 |
| frontend | В этой рабочей папке отсутствует | Нельзя проверить Expo/Mapbox 3D | Решение по SDK отложить до устройства и исходников приложения | P0 |
| FlightAware | Отсутствует | Нет учётных данных и проверенной wire schema | Protocol + disabled implementation; live pending | P1 |

Новые библиотеки и миграции не нужны. Нужен отдельно подготовленный дорожный граф
Узбекистана; walking и driving требуют корректного профиля при osrm-extract.
Публичный demo не является производственной инфраструктурой.

## Проверенные официальные источники

- [OSRM 5.5.1](https://project-osrm.org/docs/v5.5.1/api/): базовые GET-сервисы.
- [OSRM current HTTP](https://github.com/Project-OSRM/osrm-backend/blob/master/docs/http.md): более новые возможности зависят от версии deployment. Используем совместимое подмножество Trip: roundtrip или fixed first/last; distances в Table только по настройке.
- [OpenFreeMap](https://openfreemap.org/quick_start/): прямое получение стилей/тайлов приложением; MapLibre Native. Custom style размещается отдельно. На дату аудита offline download ограничен 3000 tiles или 50 MB, 4 параллельными запросами и уникальным User-Agent. Для больших загрузок требуется согласование с провайдером. Mapbox-specific 3D не проверен.
- [FlightAware overview](https://www.flightaware.com/commercial/aeroapi/): платные запросы и alerts; тариф/account не предоставлены.
- [FlightAware portal](https://www.flightaware.com/aeroapi/portal/documentation): доступна оболочка, подробные response schemas не извлечены. Нельзя считать AeroAPI normalization проверенной по официальной схеме.

## Реализованные изменения и зависимости

```mermaid
flowchart TD
  Mobile[Приложение] --> Config[GET config]
  Mobile --> OFM[OpenFreeMap style и tiles]
  Mobile --> API[FastAPI: places, routes, plans, trips]
  API --> DB[(PostgreSQL / PostGIS)]
  API --> Queue[Существующая очередь PlanRequest]
  Queue --> Worker[planning.worker]
  Worker --> Catalog[generator: снимки POI, отелей и расписаний]
  Catalog --> Local[local_routing: time-window search]
  Local --> OSRM[transport.directions: Route / Table / Trip / Nearest]
  API --> OSRM
  Worker --> Replan[replan_generator + routing_validation]
  Replan --> OSRM
  Replan --> Proposal[Предложение, conflicts, version]
  Proposal --> Apply[Отдельное подтверждение apply]
  Apply --> DB
```

Новые файлы:

- `modules/transport/routing_schemas.py`: координаты, матрицы, происхождение данных,
  порядок входных индексов, точка привязки к дороге.
- `modules/planning/local_routing.py`: ограниченный поиск допустимого расписания.
  Table передаёт направленные времена; `null` запрещает соответствующий переход.
  До 8 кандидатов, максимум 3 посещения в день. Все найденные порядки проверяются
  по времени; Trip можно включить как дополнительное предложение.
- `modules/places/travel_ranking.py`: дорожное ранжирование ограниченной выборки.
- `modules/trips/routing_validation.py`: проверка дорожных переходов предложения.
- `modules/transport/flight_status.py`: независимый от провайдера контракт статусов,
  выключенная реализация и проверка свежести сигнала отмены/изменения рейса.
- `tests/test_routing_engine.py`: provider, solver, PostGIS и API проверки.

Расширены существующие DirectionsProvider/OSRMDirections, DTO, generator/worker,
places/recommendations, replan и /config. Новые микросервисы, таблицы, Alembic
миграции и Python-зависимости не добавлены. JSONB снимки сохраняют новые поля
ScheduledVisit без миграции; старые снимки читаются благодаря значениям по умолчанию.

## Надёжность

OSRM использует уже существующий lifespan/worker `httpx.AsyncClient`. Connection/read
timeouts задаются отдельно; есть semaphore, до двух настраиваемых повторов с
exponential backoff, общий timeout операции 20 секунд, лимит координат и запросов.
Defaults: 4 одновременных запроса, 120 исходящих запросов/минуту на процесс,
1 повтор, connect 2 s / read 5 s. Повторы тоже расходуют лимит. Внешний provider URL
задаёт только оператор, не турист. Redirects автоматически не разрешаются.

Матрицы кэшируются до 60 секунд, максимум 128 записей в памяти процесса, с исходным
порядком координат и профилем. Возвращается копия: вызывающий код не меняет кэш.
Метрики `provider.metrics` считают HTTP-попытки/успехи/ошибки и cache hits;
структурированные поля логов включают service/profile/correlation_id/elapsed_ms,
без координат, тела ответа и ключей. Это локальные counters; экспорт в существующий
мониторинг инфраструктуры ещё нужен. Для нескольких worker/API процессов общий лимит
нужно обеспечить на ingress/провайдере. Performance benchmark не выполнялся.

Для initial planning каталог превращается в DTO, затем read transaction завершается
до HTTP. При replan загруженная поездка отсоединяется от сессии; перед матричной
проверкой завершён и повторный read. Генерация proposals не пишет активный маршрут.
Existing apply проверяет версию, принадлежность и выполняет изменение транзакционно.

## Точный инвентарь API

| Тип | До | После |
|---|---:|---:|
| Бизнес REST, method + path из OpenAPI /api/v1 | 101 | 101 |
| Платёжный webhook | 1 | 1 |
| Health | 2 | 2 |
| WebSocket | 0 | 0 |
| Новые публичные маршруты в этой работе | — | 0 |

Изменены контракты/поведение существующих `/config`, `/routes/directions`,
`/places/nearby`, `/recommendations`, plan-requests/options, replans/proposals
и сохранённых timeline DTO. OpenAPI строится из обновлённых Pydantic моделей.
Не добавлены optional matrix/optimize/snap, flight-status и flight-monitoring API:
нет независимого UI-сценария/подтверждённого платного провайдера.

## Что ещё НЕ завершено

1. Живой OSRM deployment не подключён и граф Узбекистана не загружен. Тесты используют
   MockTransport; они подтверждают запросы/разбор/поведение Samo, а не покрытие улиц.
   Walking graph обязателен для walking; название URL-профиля само по себе граф не меняет.
2. Полный туристический оптимизатор не завершён. Пока 60 минут на посещение,
   до 3 посещений/день, обеденный резерв вместо выбора и бронирования ресторана.
   Неизвестные часы исключены из дорожного расписания; без OSRM сохраняется старый
   частично непроверенный preview. `feasibility_status` не повышен до verified.
3. Нет координат вокзалов и подтверждённого времени hotel check-in. Используется
   прежний часовой резерв на intercity и явные предупреждения. Нельзя гарантировать
   успеть на поезд исходя только из этой оценки. Нет live traffic/доступности билетов.
4. Delay проверяет сдвинутый порядок и возвращает conflicts, если он не подходит.
   Автоматический поиск нового порядка для начавшегося дня с locked/completed stops
   не реализован. GPS принимается с согласием для сегодняшнего дня. Полный walking cap
   при replan блокируется, если неизвестна уже пройденная дистанция/крайние переходы.
5. Существующий hard budget остаётся консервативным: непроверенные расходы не позволяют
   обещать жёсткий итог. OSRM не вычисляет такси-тарифы, цены питания или ночёвок.
6. FlightAware: HTTP adapter/нормализация настоящих AeroAPI fixtures, ключи, тариф,
   квоты, push/webhook plan и polling ещё не реализованы. Контракт не содержит ключей.
   Тесты используют синтетический provider-neutral статус; это НЕ записанный AeroAPI ответ.
   Сигнал отмены только предлагает review, не создаёт background мониторинг или бронь.
7. Мобильного проекта здесь нет: Expo dev build, MapLibre Native, Mapbox custom 3D,
   gestures, attribution и offline behaviour нужно проверить на реальном устройстве.
   Прокси тайлов нет; публичный стиль допускается из фиксированного allowlist.

## Решение по инфраструктуре

Для production следует выбрать self-hosted граф Узбекистана или управляемый сервис
с подтверждёнными walking/driving профилями, Table и SLA. Перед включением нужны:
зафиксированные версия OSRM/image digest, дата и checksum OSM extract, версия Lua
профиля; отдельные preprocessing outputs для walking и driving; проверка Route/Table/
Trip/Nearest на известных узбекских маршрутах, обновления графа и резервирование.
Публичный demo в настройки автоматически не прописывается. Self-hosted deployment
в этой работе не создавался, поэтому команды установки не выдаются как испытанные.
OR-Tools сейчас не нужен для ограниченной задачи на три посещения; при увеличении
размера/ограничений выбор solver нужно пересмотреть на измерениях.

Для live-проверки позже используйте отдельный opt-in job с настроенными URL. Не
включайте платный FlightAware polling до проверки credentials, цены, квот и доступности
alerts/webhooks для конкретного аккаунта. Тогда adapter должен реализовать текущий
FlightStatusProvider, сохранив неизвестные timestamps/status как null/unknown.

## Фактическая проверка

20 ноября 2026: полный `python -m pytest -q --tb=short` на одноразовом
`postgis/postgis:16-3.7`: **73 passed, 0 failed, 0 skipped**, 30.63 s.
После последней небольшой правки (не возвращать суммарные 0 секунд при конфликте
или отсутствии измеренных переходов) повторён весь новый unit-набор:
**18 passed, 2 deselected**, 0.26 s. Две исключённые проверки требуют PostGIS
и прошли в полном прогоне. `ruff check backend` и `git diff --check` прошли.
Есть предупреждения установленных pytest/anyio о deprecated API и настройке
asyncio fixture loop scope; это не ошибки приложения.

| Проверки | Свидетельство |
|---|---|
| Route, GeoJSON, lon/lat, HTTP/JSON ошибки, timeout | test_directions.py |
| Table, asymmetry, null, shape, limits, caching, retries, unavailable mode | test_routing_engine.py |
| Trip input-index mapping, unsupported combinations; Nearest | test_routing_engine.py |
| Time windows отвергают неподходящий Trip order, поиск находит другой | test_routing_engine.py |
| Матрица действительно участвует в планировании с PostGIS; HTTP вне транзакции | test_db_planner_uses_matrix_outside_transaction |
| No overlap, museum deadline, departure cutoff, return walking distance | test_routing_engine.py |
| Межгородские режимы, расписание, ночёвки, hard budget | test_schedule_planning.py; test_p0_improvements.py |
| Delay, locks, proposal/apply, stale version и concurrency | test_p0_improvements.py; test_trips.py; test_schedule_planning.py |
| Неизменность исходного snapshot при новом routing conflict | test_revision_matrix_conflict_keeps_original_snapshot_unchanged |
| OpenFreeMap config, nearby unavailable contract, exact OpenAPI count | test_config_and_nearby_routing_contract |
| Provider-neutral flight unknown/stale/cancelled; отсутствие mutation | test_flight_unknown_stale_cancelled_never_assumed_delayed |

Живые OSRM/AeroAPI вызовы, реальные FlightAware fixtures, карта на Expo-устройстве,
производительность под нагрузкой и распределённый rate limiter НЕ проверены.
Такую интеграцию нельзя называть полностью production-ready.
