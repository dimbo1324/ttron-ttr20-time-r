# Примеры

[English](en/examples.md) · **Русский**

Больше примеров — в [examples/](../examples/).

## Кадры read-time

Запрос read-time в режиме `sum`:

```text
68 03 68 00 01 01 02 16
```

Поля:

- `68` — старт;
- `03` — длина управления, адреса и данных;
- `68` — повтор старта;
- `00` — управляющий байт запроса;
- `01` — адрес адаптера;
- `01` — команда read-time;
- `02` — аддитивная сумма по `00 01 01`;
- `16` — стоп.

Тот же запрос в режиме `crc16`:

```text
68 03 68 00 01 01 90 20 16
```

Байты CRC — CRC-16/Modbus по `00 01 01`, младший первым.

Полезная нагрузка ответа:

```text
01 32 30 32 36 2d 30 36 2d 30 34 20 31 35 3a 30 34 3a 30 35
```

Первый байт — команда `0x01`, остальное — ASCII-метка `2026-06-04 15:04:05`.

## HTTP

```sh
curl http://127.0.0.1:8080/health
curl http://127.0.0.1:8080/api/v1/ready
curl http://127.0.0.1:8080/api/v1/overview
curl http://127.0.0.1:8080/metrics
```

Сбросить режим неисправностей (PowerShell):

```powershell
curl -X PUT http://127.0.0.1:8080/api/v1/emulator/fault-mode `
  -H "Content-Type: application/json" `
  -d "{\"responseDelayMs\":0,\"corruptChecksum\":false,\"corruptChecksumProbability\":0,\"fragmentResponse\":false,\"fragmentProbability\":0,\"fragmentDelayMs\":40,\"noResponse\":false,\"closeAfterRequest\":false}"
```

Остановить и запустить опрос:

```sh
curl -X POST http://127.0.0.1:8080/api/v1/gateway/stop
curl -X POST http://127.0.0.1:8080/api/v1/gateway/start
```

Экспорт:

```sh
curl "http://127.0.0.1:8080/api/v1/export/events.json?source=all&limit=100"
curl "http://127.0.0.1:8080/api/v1/export/events.csv?source=all&limit=100"
curl http://127.0.0.1:8080/api/v1/export/overview.json
curl http://127.0.0.1:8080/api/v1/export/gateway-status.json
curl http://127.0.0.1:8080/api/v1/export/emulator-status.json
```
