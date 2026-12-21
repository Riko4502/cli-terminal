# Deployment & CI/CD

## Overview

CLI Terminal использует GitHub Actions для CI/CD. Сборка, тестирование и публикация Docker-образов автоматизированы.

---

## CI/CD Pipeline

### Workflow: CI (`.github/workflows/ci.yml`)

Запускается на каждый push и pull request в ветки `main`, `master`, `develop`.

**Jobs (порядок выполнения):**

| # | Job | Описание |
|---|-----|----------|
| 1 | `lint` | Biome lint (JS/TS) + `go vet` (Go) |
| 2 | `format` | Biome format check + `gofmt` check |
| 3 | `build` | `pnpm build:all` (Turborepo) |
| 4 | `test` | Jest/Vitest (JS/TS) + `go test` (Go) |
| 5 | `docker-build` | Сборка Docker-образов (backend + web) |
| 6 | `docker-test` | Запуск образов в контейнерах, health check |
| 7 | `security-js` | `pnpm audit` (JS-зависимости) |
| 8 | `security-go` | `govulncheck` (Go-зависимости) |
| 9 | `security-trivy` | Trivy scan Docker-образов (CRITICAL, HIGH) |

Все jobs работают параллельно, где нет зависимостей.

### Workflow: Release (`.github/workflows/release.yml`)

Запускается при push тега `1.*.*` на ветку `main`.

**Jobs (последовательно):**

| # | Job | Описание |
|---|-----|----------|
| 1 | `version` | Извлечение версии из тега |
| 2 | `docker-release` | Build + push образов в GHCR с тегами `1.x.x` и `latest` |
| 3 | `github-release` | Создание GitHub Release с changelog |

---

## Docker Images

### Сервисы

| Сервис | Dockerfile | Порт | Registry |
|--------|-----------|------|----------|
| **Backend** | `apps/backend/Dockerfile` | 8080 | `ghcr.io/<repo>/backend` |
| **Web** | `apps/web/Dockerfile` | 3000 | `ghcr.io/<repo>/web` |

### Теги образов

| Тег | Когда используется |
|-----|-------------------|
| `1.0.0` | Точная версия (при релизе) |
| `latest` | Последний релиз |
| `build` | CI (pull requests, не публикуется) |
| `scan` | Trivy scanning (не публикуется) |

### Backend Image

**Multi-stage build:**
1. `builder` — Go 1.22-alpine, компиляция с ldflags для version/commit
2. `production` — Alpine 3.20, non-root user (`appuser`), bash для PTY

**Labels:**
```
org.opencontainers.image.source=https://github.com/cli-terminal/cli-terminal
org.opencontainers.image.description=CLI Terminal Backend Service
org.opencontainers.image.version=1.0.0
org.opencontainers.image.revision=abc123
```

**Version injection:**
```bash
docker build \
  --build-arg VERSION=1.0.0 \
  --build-arg COMMIT_SHA=abc123 \
  -t ghcr.io/cli-terminal/backend:1.0.0 \
  ./apps/backend
```

Версия доступна в логах при старте:
```json
{"level":"info","msg":"starting server","version":"1.0.0","commit":"abc123","buildDate":"2026-12-21","host":"0.0.0.0","port":8080}
```

### Web Image

**Multi-stage build:**
1. `deps` — Node 22-alpine, установка зависимостей через pnpm
2. `builder` — Сборка Next.js (`output: standalone`)
3. `runner` — Production-образ, non-root user (`nextjs`), standalone output

**Требования:**
- `next.config.ts` должен содержать `output: 'standalone'`
- pnpm workspace настроен (pnpm-workspace.yaml)

---

## GitHub Container Registry (GHCR)

### Авторизация

GitHub Actions использует `GITHUB_TOKEN` автоматически. Для локальной push:

```bash
echo $GHCR_TOKEN | docker login ghcr.io -u $GITHUB_USER --password-stdin
```

### Pull образов

```bash
docker pull ghcr.io/cli-terminal/backend:1.0.0
docker pull ghcr.io/cli-terminal/web:latest
```

### Permissions

Workflow требует:
```yaml
permissions:
  contents: write
  packages: write
```

---

## Local Development

### Docker Compose

```bash
# Build all images
pnpm run docker:build

# Start services
pnpm run docker:up

# View logs
pnpm run docker:logs

# Stop services
pnpm run docker:down
```

### docker-compose.yml

```yaml
version: '3.8'

services:
  backend:
    build:
      context: ./apps/backend
      dockerfile: Dockerfile
      args:
        VERSION: dev
        COMMIT_SHA: local
    ports:
      - "8080:8080"
    environment:
      - SERVER_HOST=0.0.0.0
      - SERVER_PORT=8080
    volumes:
      - ./apps/backend:/app  # Hot-reload for development

  web:
    build:
      context: .
      dockerfile: apps/web/Dockerfile
    ports:
      - "3000:3000"
    environment:
      - NEXT_PUBLIC_API_URL=http://localhost:8080
    depends_on:
      - backend
```

### Локальная сборка образов

```bash
# Backend
docker build -t cli-terminal/backend:dev \
  --build-arg VERSION=dev \
  --build-arg COMMIT_SHA=$(git rev-parse --short HEAD) \
  ./apps/backend

# Web
docker build -t cli-terminal/web:dev \
  -f apps/web/Dockerfile \
  .
```

---

## Release Process

### Создание релиза

```bash
# 1. Убедись, что main в актуальном состоянии
git checkout main
git pull origin main

# 2. Создай тег (semver без 'v')
git tag 1.0.0

# 3. Push тега
git push origin 1.0.0

# 4. CI запустит release workflow автоматически
#    - Соберёт образы
#    - Опубликует в GHCR
#    - Создаст GitHub Release
```

### Версионирование

Используем **SemVer** без префикса `v`:

| Тег | Тип | Описание |
|-----|-----|----------|
| `1.0.0` | Major | Крупные изменения, несовместимые апгрейды |
| `1.1.0` | Minor | Новые фичи, обратно совместимые |
| `1.0.1` | Patch | Багфиксы, обратно совместимые |

### Release Notes

GitHub Release создаётся автоматически с:
- Changelog из коммитов после последнего тега
- Таблица с Docker-образами и тегами
- Ссылки на GHCR

---

## Security Scanning

### Trivy

Сканирует Docker-образы на уязвимости (CRITICAL, HIGH).

```yaml
# В CI:
- name: Run Trivy vulnerability scanner (backend)
  uses: aquasecurity/trivy-action@v0.36.0
  with:
    image-ref: ghcr.io/cli-terminal/backend:scan
    format: sarif
    output: trivy-backend-results.sarif
    severity: CRITICAL,HIGH
```

Результаты загружаются в GitHub Security tab.

### pnpm audit

Проверяет JS-зависимости:
```bash
pnpm audit --production --audit-level=high
```

### govulncheck

Проверяет Go-зависимости:
```bash
govulncheck ./...
```

---

## Environment Variables for Docker

### Backend

| Переменная | По умолчанию | Описание |
|------------|--------------|----------|
| `SERVER_HOST` | `0.0.0.0` | Адрес bind |
| `SERVER_PORT` | `8080` | Порт HTTP |
| `SSH_DEFAULT_PORT` | `22` | Порт SSH по умолчанию |
| `SSH_TIMEOUT` | `30` | Таймаут SSH (сек) |
| `LOG_LEVEL` | `info` | Уровень логирования |

### Web

| Переменная | По умолчанию | Описание |
|------------|--------------|----------|
| `NEXT_PUBLIC_API_URL` | `http://localhost:8080` | URL API |
| `NEXT_PUBLIC_REALTIME_URL` | `ws://localhost:8081` | URL WebSocket |
| `NODE_ENV` | `production` | Environment |
| `PORT` | `3000` | Порт Next.js |

---

## Quick Reference

### Commands

```bash
# Local build + run
docker compose up --build

# Build specific service
docker compose build backend
docker compose build web

# Push to GHCR
docker tag ghcr.io/cli-terminal/backend:1.0.0 ghcr.io/yourname/cli-terminal/backend:1.0.0
docker push ghcr.io/yourname/cli-terminal/backend:1.0.0

# Create release
git tag 1.0.0 && git push origin 1.0.0
```

### Key Files

```
.github/workflows/ci.yml        ← CI pipeline
.github/workflows/release.yml   ← Release pipeline
apps/backend/Dockerfile         ← Backend image
apps/web/Dockerfile             ← Web image
apps/backend/.dockerignore      ← Backend build context
docker-compose.yml              ← Local Docker services
```
