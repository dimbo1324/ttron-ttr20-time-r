# Разработка

[English](en/development.md) · **Русский**

## Инструменты

- Go `1.27` (точная версия — в `go.mod`).
- Node 24 для консоли и pnpm 12 (закреплён полем `packageManager` в
  `web/package.json`; `corepack enable` подхватит нужную версию).
- Docker для стека Compose; проверки, которым он нужен, сообщают об этом и
  пропускаются, если его нет.

Репозиторий — один корневой Go-модуль; `go.work` не используется.

## Коротко

```sh
go run ./tools/checks release
```

Форматирование, границы зависимостей, ссылки в документации, `go vet`, тесты,
сборка, конфигурация Compose и пробная очистка — от дешёвого к дорогому, чтобы
неотформатированный файл обнаруживался за пять секунд, а не после сборки
Compose.

С `make` то же самое — `make release-check`; `make verify` — подмножество без
Docker.

## Запуск сервисов

```sh
go run ./cmd/ft12-emulator -listen 127.0.0.1:9000 -grpc-listen 127.0.0.1:9100
go run ./cmd/ft12-gateway  -target 127.0.0.1:9000 -grpc-listen 127.0.0.1:9200
go run ./cmd/ft12-api      -http-listen 127.0.0.1:8080 -emulator-grpc 127.0.0.1:9100 -gateway-grpc 127.0.0.1:9200
go run ./cmd/ft12-client   -host 127.0.0.1 -port 9000 -crc sum -pollstep 5
```

Без флагов шлюз делает то, что требует задание: читает часы устройства на пятой
секунде каждой минуты. Для стенда, за которым вы наблюдаете, удобнее
фиксированный темп:

```sh
go run ./cmd/ft12-gateway -target 127.0.0.1:9000 -schedule interval -interval 1s
```

CRC-16/Modbus вместо аддитивной суммы — с обеих сторон:

```sh
go run ./cmd/ft12-emulator -listen 127.0.0.1:9000 -mode crc16
go run ./cmd/ft12-gateway  -target 127.0.0.1:9000 -mode crc16
```

Парк устройств вместо одного:

```sh
go run ./cmd/ft12-gateway -devices examples/devices.demo.json
```

## Консоль

```sh
pnpm --dir web install
pnpm --dir web dev        # http://localhost:3000, /upstream -> FT12_API_URL
pnpm --dir web typecheck
pnpm --dir web lint       # Biome
pnpm --dir web test       # Vitest
pnpm --dir web build
pnpm --dir web check      # всё четыре
```

Устройство `web/` описано в [Веб-консоли](console.md).

## Всё сразу

```sh
docker compose up --build
docker compose down -v
```

Консоль — `http://localhost:3000`, API — `http://localhost:8080`. Оверлей с
горячей перезагрузкой — в [Docker](docker.md).

## Отдельные сборки

```sh
go build -o bin/ft12-emulator    ./cmd/ft12-emulator
go build -o bin/ft12-gateway     ./cmd/ft12-gateway
go build -o bin/ft12-api         ./cmd/ft12-api
go build -o bin/ft12-client      ./cmd/ft12-client
go build -o bin/ft12-cli         ./cmd/ft12-cli
go build -o bin/ft12-healthcheck ./cmd/ft12-healthcheck
```

## Проверки репозитория

Правила, которые не выразить компилятором и тестами, живут в `tools/checks` —
одной Go-команде с подкомандами:

```sh
go run ./tools/checks architecture    # границы зависимостей
go run ./tools/checks format          # gofmt по отслеживаемым Go-файлам
go run ./tools/checks ignored         # исходники, скрытые .gitignore
go run ./tools/checks doc-links       # локальные ссылки в Markdown
go run ./tools/checks coverage        # сводка покрытия и нижняя граница
go run ./tools/checks clean-runtime   # удаление артефактов сборки и запуска
go run ./tools/checks release         # всё перечисленное плюс тесты и сборка
```

Одна Go-программа вместо пар скриптов shell и PowerShell: то, что запускает CI,
и то, что можно запустить локально, совпадает на любой платформе.

Проверка `ignored` появилась после случая, когда шаблон `coverage.*` в
`.gitignore` молча спрятал исходник `tools/checks/coverage.go`: локально всё
работало, а CI на чистом клоне падал. Слишком широкий шаблон не ломает машину,
на которой файл есть, — он ломает все остальные.

Проверка архитектуры держит `internal/protocol` независимым от транспортов,
конфигурации, логирования, сервисов и адаптеров, а эмулятор и шлюз — независимыми
друг от друга. Она читает реальный граф импортов из `go list` и сообщает цепочку
и строку первого шага.

## Линтеры

```sh
make lint        # golangci-lint
make lint-web    # Biome
```

`golangci-lint` запускает стандартный набор плюс `bodyclose`, `errorlint`,
`unconvert`, `nilerr` и `misspell`; в `_test.go` ослаблен `errcheck`.
Конфигурация — `.golangci.yml`, нужен golangci-lint v2.

Консоль использует Biome (`web/biome.json`) для линтинга и форматирования с
рекомендованным набором правил.

## Логи и отчёты

Всё, что создаёт запуск, попадает в `runtime/` (игнорируется Git, удаляется
`go run ./tools/checks clean-runtime`):

```text
runtime/logs/       логи сервисов, если задан файл лога
runtime/reports/    покрытие и результаты тестов обоих стеков
```

Логи сервисов по умолчанию — `runtime/logs/<service>.log`. `-log <путь>`
переносит лог, `-log ""` направляет его в stdout (так работает Compose). Не
логируйте секреты и тела запросов; hex кадров — локальная диагностика.

```sh
make reports
```

Пишет `go-coverage.out` с HTML-отчётом и покрытие консоли (HTML, lcov и JSON-
сводку) в `web-coverage/`.

```sh
go run ./tools/checks coverage --min 70
```

Выводит сводку и падает ниже нижней границы. Написанный вручную код считается
отдельно от сгенерированного protobuf.

## Скриншоты для документации

Скриншоты в `docs/media/` (русские) и `docs/media/en/` (английские) делает
скрипт на работающей консоли — см. [tools/docmedia](../tools/docmedia/README.md).
Он не входит в обычную сборку; запускайте его после изменения интерфейса.

## Активный и старый код

Активный Go-код — в `cmd/`, `internal/` и `tools/`. `legacy/python` и
`legacy/go_sln` хранятся для сравнения и исключены из политики форматирования,
сборки и тестов. Активный код не может их импортировать — это проверяется.

`.gitattributes` закрепляет LF для текстовых форматов репозитория.
