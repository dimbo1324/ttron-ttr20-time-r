# Docker

[English](en/docker.md) · **Русский**

Весь стек — эмулятор устройства, шлюз опроса, HTTP API и веб-консоль —
собирается и запускается одной командой. Он предназначен для разработки и
смоук-тестов, а не для публикации в интернет.

## Быстрый старт

```sh
docker compose up --build
```

Откройте:

- консоль: `http://localhost:3000` — см. [Веб-консоль](console.md);
- health API: `http://localhost:8080/health`;
- готовность API: `http://localhost:8080/api/v1/ready`.

Остановить и удалить тома:

```sh
docker compose down -v
```

## Сервисы

| Сервис | Образ | Внутренние порты | Порты хоста |
| --- | --- | --- | --- |
| `ft12-emulator` | `deploy/docker/go-service.Dockerfile` | `9000`, `9100` | `9000`, `9100` |
| `ft12-gateway` | `deploy/docker/go-service.Dockerfile` | `9200` | `9200` |
| `ft12-api` | `deploy/docker/go-service.Dockerfile` | `8080` | `8080` |
| `ft12-console` | `deploy/docker/console.Dockerfile` | `3000` | `3000` |
| `prometheus` | `prom/prometheus` | `9090` | `9090` |

Prometheus необязателен и запускается только с профилем `observability`.

```text
ft12-emulator:9000  <- ft12-gateway
ft12-emulator:9100  <- ft12-api
ft12-gateway:9200   <- ft12-api
ft12-api:8080       <- ft12-console (прокси nginx), HTTP-клиенты
ft12-console:3000   <- браузеры
```

## Образ консоли

Консоль собирается Node 24 и pnpm 12 в статические файлы, которые отдаёт
непривилегированный nginx (`nginxinc/nginx-unprivileged`, alpine). Тот же nginx
пересылает `/upstream/*` в API, так что браузер видит один origin и CORS не
нужен.

Адрес API задаётся при запуске, а не при сборке: конфигурация nginx — шаблон
(`deploy/docker/console.nginx.conf.template`), который точка входа образа
заполняет из `FT12_API_URL` (по умолчанию `http://ft12-api:8080`). Один образ
работает с любым API.

nginx также отдаёт защитные заголовки
(`deploy/docker/console.security-headers.conf`): Content-Security-Policy только
для своего origin, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`.
Хэшированные ресурсы кэшируются на год, `index.html` не кэшируется. Шрифты
выпускаются отдельными файлами, а не встраиваются data-URI, иначе их
заблокировала бы CSP.

## Оверлей для разработки

```sh
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

Оверлей заменяет консоль на dev-сервер Vite с примонтированным `web/src`, так
что правка видна через секунду, без пересборки образа. Остальное работает как в
production. Это отдельный файл, а не `docker-compose.override.yml`, который
Compose подхватил бы молча.

## Логи

Каждый Go-сервис запускается с `-log ""` и пишет в stdout, где его видит
`docker logs`. Путь по умолчанию, `runtime/logs/<service>.log`, внутри
контейнера недоступен для записи: процесс работает как `nonroot`.

## Проверки работоспособности

| Сервис | Проверка |
| --- | --- |
| Эмулятор | `/app/ft12-healthcheck -tcp 127.0.0.1:9100` |
| Шлюз | `/app/ft12-healthcheck -tcp 127.0.0.1:9200` |
| API | `/app/ft12-healthcheck -url http://127.0.0.1:8080/api/v1/ready` |
| Консоль | `wget --spider http://127.0.0.1:3000/healthz` |

Go-образы — distroless, без shell и curl, поэтому несут
`cmd/ft12-healthcheck`. Образ консоли основан на alpine и имеет busybox `wget`.

## Контексты сборки и защита

У каждого Dockerfile свой ignore-файл (`<имя>.Dockerfile.dockerignore`), который
BuildKit предпочитает общему `.dockerignore`. Каждый из них — «белый список»:
Go-образ получает только `go.mod`, `go.sum`, `cmd/`, `internal/` и `proto/`,
образ консоли — только `web/` и два файла nginx.

- Базовые образы закреплены по digest; тег указан в комментарии.
- Многоэтапные сборки; ни один итоговый образ не содержит компилятора.
- Go-сервисы — статические бинарники (`CGO_ENABLED=0`) на
  `distroless/static-debian12:nonroot`.
- nginx работает без привилегий на порту 3000.
- Секреты, `.env`, логи и бинарники в контекст сборки не попадают.

## Команды

```sh
docker compose config
docker compose build
docker compose up -d --wait
docker compose ps
docker compose logs -f
docker compose down -v
```

Смоук:

```sh
curl http://127.0.0.1:8080/health
curl http://127.0.0.1:8080/api/v1/ready
curl http://127.0.0.1:8080/api/v1/overview
curl http://127.0.0.1:8080/metrics
curl http://127.0.0.1:3000/healthz
curl http://127.0.0.1:3000/upstream/api/v1/health
```

## Ограничения

Нет аутентификации, TLS, хранения данных, управления секретами, Kubernetes и
облачного развёртывания. Не открывайте этот стек в недоверенную сеть.
