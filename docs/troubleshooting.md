# Устранение неполадок

[English](en/troubleshooting.md) · **Русский**

## Версия Go

Модуль объявляет Go `1.27.4`; при `GOTOOLCHAIN=auto` (по умолчанию) более старый
локальный Go сам скачает нужную версию.

Признаки: `go: errors parsing go.mod`, `go: unknown directive`, в CI сборка
проходит, локально — нет.

Что делать: установить версию из `go.mod`, проверить `go version` и
`go env GOMOD` из корня репозитория.

## Docker-демон недоступен

Признаки: `Cannot connect to the Docker daemon`; `docker compose config`
работает, а build/up — нет.

Что делать: запустить Docker Desktop или службу Docker, проверить `docker info`.
Без Docker всё равно можно прогнать проверки Go, архитектуры и ссылок.

## Ошибки реестра образов (EOF, pull)

Временные сетевые сбои при загрузке `golang`, `node`, `nginx`, distroless или
Prometheus. Повторите `docker compose build`, выполните `docker pull` для
проблемного образа, проверьте прокси и файрвол.

## Порты заняты

Порты по умолчанию: `9000` — TCP эмулятора, `9100` — gRPC эмулятора, `9200` —
gRPC шлюза, `8080` — HTTP API, `3000` — консоль, `9090` — Prometheus.

Проверка в Windows:

```powershell
Get-NetTCPConnection -LocalPort 9000,9100,9200,8080,3000,9090 -ErrorAction SilentlyContinue
```

Остановить старый стек:

```sh
docker compose down -v
```

`pnpm --dir web dev` и контейнер `ft12-console` оба используют порт 3000:
остановите одно, прежде чем запускать другое, иначе `docker compose up`
завершится ошибкой «ports are not available».

## Консоль пишет «API недоступен»

Живой источник обращается к ft12-api через `/upstream` на собственном origin
консоли. Проверьте по порядку:

- API отвечает напрямую: `curl http://127.0.0.1:8080/api/v1/health`;
- в разработке Vite запущен с правильным `FT12_API_URL` (по умолчанию
  `http://127.0.0.1:8080`);
- в Docker отвечает `curl http://127.0.0.1:3000/upstream/api/v1/health`, а в
  `docker compose logs ft12-console` нет ошибок upstream.

Источник «Стенд» бэкенд не требует — переключитесь на него, чтобы исключить
саму консоль.

## Готовность API не проходит

`/api/v1/ready` возвращает `503`, если API не достаёт до gRPC эмулятора или
шлюза. Проверьте `docker compose ps`,
`docker compose logs ft12-emulator ft12-gateway ft12-api` и флаги API в Compose:
`-emulator-grpc ft12-emulator:9100`, `-gateway-grpc ft12-gateway:9200`.

## Цель Prometheus недоступна

```sh
docker compose --profile observability up -d --build
```

Откройте `http://localhost:9090` и проверьте цели; ожидается
`ft12-api:8080/metrics`.

## Windows без `make`

Ничего здесь `make` не требует: проверки репозитория — одна Go-программа,
команды одинаковы на всех платформах.

```sh
go run ./tools/checks release
go run ./tools/checks architecture
go run ./tools/checks doc-links
```

Предупреждение Git о замене LF на CRLF в некоторых конфигурациях Windows
ожидаемо и само по себе не означает изменения содержимого.

## Проверка форматирования Go падает в Windows CI

Выполните `go fmt ./...` и `go run ./tools/checks format`, убедитесь, что
`.gitattributes` на месте. Проверка нормализует CRLF/LF, так что падение
означает реальное расхождение форматирования. `legacy/` в исправления не
включайте.

## Копятся логи и временные файлы

Логи сервисов по умолчанию пишутся в `runtime/logs` (игнорируется Git).

```sh
go run ./tools/checks clean-runtime --dry-run
go run ./tools/checks clean-runtime
```
