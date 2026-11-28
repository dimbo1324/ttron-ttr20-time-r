# CI

[English](en/ci.md) · **Русский**

Три workflow. `ci.yml` запускается при каждом push и pull request в `main`;
`security.yml` — при push в `main`, pull request, раз в неделю и вручную;
`release.yml` — по тегу.

Права workflow — только чтение, кроме задач, которым нужно больше (публикация
релиза, загрузка результатов CodeQL). Более старые запуски для той же ветки
отменяются. Все actions — на мажорных версиях, работающих на Node 24
(`actions/*@v7`, `pnpm/action-setup@v6`, `github/codeql-action@v4`, …);
Dependabot поддерживает их актуальными.

## Каждый push — `ci.yml`

| Задача | Раннер | Что проверяет |
| --- | --- | --- |
| `backend` | Ubuntu, Windows, macOS | `gofmt`, `go vet`, `go test ./...`, `go build ./...` |
| `race` | Ubuntu | `go test -race ./...` |
| `lint` | Ubuntu | golangci-lint (закреплённая версия) |
| `repository` | Ubuntu | границы зависимостей, скрытые от git исходники, ссылки в Markdown, пробная очистка |
| `frontend` | Ubuntu | `tsc`, Biome, Vitest с порогами покрытия, production-сборка |
| `coverage` | Ubuntu | покрытие Go с нижней границей 70 %, отчёт сохраняется |
| `docker` | Ubuntu | оба файла Compose, сборка всех образов, запуск стека и смоук |

Матрица из трёх ОС нужна потому, что проект разрабатывается на Windows, а
разворачивается на Linux, и проблемы (переводы строк, разделители путей)
возникают именно на этой границе.

Задача `docker` ждёт все health-check (`docker compose up --wait`), затем
опрашивает API и консоль, в том числе API **через прокси nginx консоли** — путём,
которым идёт браузер.

## Безопасность — `security.yml`

| Задача | Что ищет |
| --- | --- |
| `govulncheck` | достижимые из кода уязвимости Go для версии toolchain из `go.mod` |
| `npm-audit` | уязвимости уровня high и critical в production-зависимостях консоли |
| `codeql` | Go и TypeScript, набор `security-and-quality` |

Еженедельный запуск — главное: код, который не менялся, всё равно становится
уязвимым. Уязвимость стандартной библиотеки исправляется повышением директивы
`go` в `go.mod` (и digest образа `golang`), модуля — `go get -u`, npm-пакета —
обновлением `web/package.json` и lock-файла.

Dependabot (`.github/dependabot.yml`) раз в неделю предлагает обновления Go-
модулей, npm (мажорные версии React — отдельной группой), GitHub Actions и
базовых образов Docker.

## Каждый тег — `release.yml`

По тегу `v*`:

1. **verify** — полный гейт заново, Go и консоль.
2. **binaries** — linux/amd64, linux/arm64, windows/amd64, darwin/arm64 с
   SHA-256.
3. **images** — мультиархитектурные образы в GHCR с SBOM и аттестацией,
   сканирование Trivy.
4. **release** — релиз GitHub с заметками из раздела версии в
   [CHANGELOG.md](../CHANGELOG.md).

Всё можно отрепетировать, запустив workflow вручную с выключенным **Publish**.
См. [Выпуск версии](release.md).

## То же локально

```sh
go run ./tools/checks release
golangci-lint run ./...
go test -race ./...
pnpm --dir web check
docker compose config
```

`go test -race` требует cgo и компилятор C. Без него (обычная установка
Windows) запускайте в образе Go:

```sh
docker run --rm -v "$PWD:/src" -w /src golang:1.27-bookworm go test -race ./...
```

## Форматирование и переводы строк

Проверка формата сравнивает вывод `gofmt` после нормализации CRLF/LF, поэтому
checkout в Windows не падает из-за одних переводов строк, а реальное
расхождение форматирования ловится. `.gitattributes` закрепляет LF для
используемых текстовых форматов.
