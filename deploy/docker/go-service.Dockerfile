# syntax=docker/dockerfile:1.7

# Base images are pinned by digest, not by tag. A tag is a moving pointer:
# `golang:1.27-bookworm` today and next month are two different filesystems,
# so a build that "worked yesterday" can quietly produce a different image
# from an unchanged Dockerfile. The tag stays in the comment so a reader can
# still tell what it is.

# golang:1.27-bookworm
FROM golang@sha256:5f1b98fa02fe396ebce2a0227a0e08309e11792915b9dd2e1f71053d7e7e6666 AS builder
WORKDIR /src

ARG SERVICE=ft12-api
ARG VERSION=dev
ARG COMMIT=unknown
ARG BUILD_DATE=unknown

COPY go.mod go.sum ./
RUN go mod download

COPY cmd ./cmd
COPY internal ./internal
COPY proto ./proto

RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X github.com/dimbo1324/ttron-ttr20-time-r/internal/version.Version=${VERSION} -X github.com/dimbo1324/ttron-ttr20-time-r/internal/version.Commit=${COMMIT} -X github.com/dimbo1324/ttron-ttr20-time-r/internal/version.BuildDate=${BUILD_DATE}" -o /out/service ./cmd/${SERVICE}
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/ft12-healthcheck ./cmd/ft12-healthcheck

# gcr.io/distroless/static-debian12:nonroot (CGO_ENABLED=0 binaries need no libc)
FROM gcr.io/distroless/static-debian12@sha256:afa5c872c891853ca7fcf1f12c3edb23f7eeef36189728842dd51042ff57f7ab
WORKDIR /app
COPY --from=builder /out/service /app/service
COPY --from=builder /out/ft12-healthcheck /app/ft12-healthcheck
USER nonroot:nonroot
ENTRYPOINT ["/app/service"]
