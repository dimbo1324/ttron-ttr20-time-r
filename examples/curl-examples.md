# Примеры curl

[English](curl-examples.en.md) · **Русский**

Сначала запустите стек:

```sh
docker compose up -d --build --wait
```

Health, готовность, обзор:

```sh
curl http://127.0.0.1:8080/health
curl http://127.0.0.1:8080/api/v1/ready
curl http://127.0.0.1:8080/api/v1/overview
```

События:

```sh
curl "http://127.0.0.1:8080/api/v1/events?source=all&limit=20"
```

Статус эмулятора и шлюза:

```sh
curl http://127.0.0.1:8080/api/v1/emulator/status
curl http://127.0.0.1:8080/api/v1/gateway/status
```

Вернуть эмулятор в нормальный режим (PowerShell):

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

Метрики:

```sh
curl http://127.0.0.1:8080/metrics
```

Экспорт:

```sh
curl "http://127.0.0.1:8080/api/v1/export/events.json?source=all&limit=100"
curl "http://127.0.0.1:8080/api/v1/export/events.csv?source=all&limit=100"
curl http://127.0.0.1:8080/api/v1/export/overview.json
curl http://127.0.0.1:8080/api/v1/export/gateway-status.json
curl http://127.0.0.1:8080/api/v1/export/emulator-status.json
```
