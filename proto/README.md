# Контракты protobuf

[English](README.en.md) · **Русский**

Контракты gRPC лежат в `proto/ft12/v1`:

- `common.proto`
- `emulator.proto`
- `gateway.proto`

Сгенерированный Go-код хранится в репозитории:

```text
internal/api/grpc/ft12/v1
```

Генерация:

```sh
make proto
```

Нужные инструменты:

```sh
go install google.golang.org/protobuf/cmd/protoc-gen-go@latest
go install google.golang.org/grpc/cmd/protoc-gen-go-grpc@latest
```

`protoc` также должен быть в `PATH`.
