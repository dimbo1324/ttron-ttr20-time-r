# HTTP API

[English](en/http-api.md) · **Русский**

Тонкий HTTP/JSON-адаптер для консоли и локальных инструментов. Бизнес-логика
остаётся в сервисах эмулятора и шлюза за плоскостью управления gRPC; этот слой
только отображает DTO.

## Запуск

```sh
go run ./cmd/ft12-api -http-listen 127.0.0.1:8080 -emulator-grpc 127.0.0.1:9100 -gateway-grpc 127.0.0.1:9200
```

## Эндпоинты

- `GET /health`
- `GET /api/v1/health`
- `GET /api/v1/ready`
- `GET /metrics`
- `GET /api/v1/config`
- `GET /api/v1/overview`
- `GET /api/v1/emulator/status`
- `GET /api/v1/emulator/fault-mode`
- `PUT /api/v1/emulator/fault-mode`
- `GET /api/v1/emulator/events?limit=100`
- `GET /api/v1/gateway/status`
- `POST /api/v1/gateway/start`
- `POST /api/v1/gateway/stop`
- `GET /api/v1/gateway/last-read-time`
- `GET /api/v1/gateway/events?limit=100`
- `GET /api/v1/gateway/fleet`
- `GET /api/v1/gateway/history`
- `PUT /api/v1/gateway/settings`
- `GET /api/v1/events?source=all&limit=100`
- `GET /api/v1/export/events.json?source=all&limit=100`
- `GET /api/v1/export/events.csv?source=all&limit=100`
- `GET /api/v1/export/overview.json?limit=50`
- `GET /api/v1/export/emulator-status.json`
- `GET /api/v1/export/gateway-status.json`

## Статус шлюза

`GET /api/v1/gateway/status` возвращает плоские счётчики соединения и пять
вложенных разделов о том, *как* работает шлюз:

- `schedule` — время опроса: `mode` (`interval` или `aligned`), `intervalMs`,
  `offsetMs`, `nextPollAt`.
- `retry` — бюджет повторов в сессии (`attempts`, `delayMs`, `maxDelayMs`) и его
  расход (`totalRetries`, `exhaustedPolls`).
- `clock` — измеренные часы устройства. `skewMs` со знаком: плюс — устройство
  спешит. `state` (`unknown` / `ok` / `warn` / `critical`) оценивается по
  `medianSkewMs`, потому что один замер несёт в себе весь круговой путь.
  `driftPerDayMs` — скорость по методу наименьших квадратов, `driftFit` — её R²;
  дрейф определяется только по окну не короче одной минуты.
- `health` — доступность с гистерезисом (`state`, `availability`,
  `consecutiveFailures`, политика `degradeAfter` / `offlineAfter` /
  `recoverAfter`) и перцентили задержки.
- `identity` — паспорт устройства из ответа read-identity. `supported`
  становится `false`, если устройство отвечает на запрос простым ACK.

Все длительности — в миллисекундах. `clock.state` и `health.state` всегда
содержат имя состояния, а не пустую строку.

## Парк устройств

`GET /api/v1/gateway/fleet` возвращает `summary` — число устройств по состоянию
и часам, а также `worstClockSkewMs` и `worstClockDeviceId` — и `devices`,
массив тех же объектов статуса. Шлюз без реестра сообщает парк из одного
устройства.

## Настройки шлюза

`PUT /api/v1/gateway/settings` перенастраивает шлюз, даже если он сейчас
опрашивает:

```json
{
  "scheduleMode": "aligned",
  "pollIntervalMs": 60000,
  "pollOffsetMs": 5000,
  "requestTimeoutMs": 1500,
  "retryAttempts": 2,
  "retryDelayMs": 200,
  "clockWarnMs": 2000,
  "clockCriticalMs": 30000,
  "degradeAfter": 3,
  "offlineAfter": 10,
  "recoverAfter": 2
}
```

Ответ содержит `settings` — то, что реально применено (политика повторов
дополняет максимальную отсрочку сама), — и `status`, чтобы клиенту не делать
второй запрос.

Свойства, на которые можно опираться:

- **Всё или ничего.** Проверка выполняется до применения; отклонённый запрос
  оставляет шлюз как был.
- **Текущий опрос не прерывается.** Опрос заканчивается с тем таймаутом, с
  которым начался.
- **Смена расписания не ждёт старого интервала.** Шлюз, ожидающий минуту,
  перепланирует опрос сразу.

Недопустимые значения возвращают `400 INVALID_ARGUMENT` с причиной: например,
таймаут не меньше интервала, смещение не меньше интервала или критический порог
ниже предупредительного.

**Что не настраивается.** Адрес цели, режим суммы и адрес адаптера — это
идентичность, а не настройки: их смена на ходу рассинхронизирует кадры с
устройством. Размеры окон часов и состояния отсутствуют, потому что изменение
кольцевого буфера уничтожает историю.

**Какое устройство.** В режиме реестра — основное (первое по id); его называет
`status.deviceId`.

## История шлюза

`GET /api/v1/gateway/history` возвращает два скользящих окна, от старых к новым:

- `clockSamples` — `at`, `skewMs`, `roundTripMs` для каждого замера;
- `healthOutcomes` — `at`, `success`, `latencyMs` для каждого опроса
  (`latencyMs` имеет смысл только при `success`).

Это отдельный вызов, чтобы обычное чтение статуса оставалось фиксированного
размера.

## Режим неисправностей

```json
{
  "responseDelayMs": 0,
  "corruptChecksum": false,
  "corruptChecksumProbability": 0,
  "fragmentResponse": false,
  "fragmentProbability": 0,
  "fragmentDelayMs": 40,
  "noResponse": false,
  "closeAfterRequest": false
}
```

## CORS

По умолчанию выключен (`-cors-origin ""`): консоль обращается к API через свой
origin. Укажите origin, чтобы разрешить прямые вызовы ещё одной странице.

## Модель ошибок

```json
{
  "error": {
    "code": "GATEWAY_UNAVAILABLE",
    "message": "gateway gRPC service is unavailable"
  }
}
```

Неверный JSON и ошибки валидации — `400`, неподдерживаемый метод — `405`, сбои
gRPC — `502`/`503`, истёкший срок — `504`.

## Готовность

`GET /api/v1/ready` проверяет, что API достаёт до обоих gRPC-сервисов: `200`,
если оба отвечают, `503` — если хотя бы один недоступен.

## Метрики

`GET /metrics` отдаёт метрики в формате Prometheus: число HTTP-запросов и их
суммарную длительность по методу, пути и статусу. Хранится не более 512 рядов;
остальное учитывается под путём `/_other`, поэтому сканер случайных URL не
может раздуть реестр.

`GET /health` также содержит данные сборки: `version`, `commit`, `buildDate`.

## Экспорт

Эндпоинты экспорта только читают и используют те же данные gRPC, что и обычный
API; локальные логи и пути файловой системы они не принимают.

`source` — `all`, `emulator` или `gateway`. `limit` — целое от `1` до `1000`,
иначе `400 INVALID_LIMIT`.

Колонки CSV событий:

```text
timestamp,source,service,direction,command,checksumMode,remoteAddr,rawHex,message,error
```

CSV формируется стандартным `encoding/csv`, поэтому запятые, кавычки и переводы
строк экранируются. JSON отдаётся с отступами и полем `exportedAt`. Ответы
содержат `Content-Disposition` с именем вида `ft12-events-YYYYMMDD-HHMMSS.csv`.

Экспорт может содержать диагностику протокола, сырой hex, адреса и счётчики —
это локальные артефакты для отладки.

## Архитектура

HTTP-обработчики зависят от небольших интерфейсов, реализованных gRPC-клиентами.
Они не импортируют пакеты сервисов и не дублируют логику протокола и опроса.
