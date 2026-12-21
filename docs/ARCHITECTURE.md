# CLI Terminal — Architecture Guide

## Overview

CLI Terminal is a web-based terminal for connecting to remote servers via SSH, RDP, and VNC. Built as a monorepo with Turborepo + pnpm workspaces.

## Quick Links

| Area | Documentation |
|------|--------------|
| **Frontend** | [docs/architecture/frontend.md](./architecture/frontend.md) |
| **Backend (Core)** | [docs/architecture/backend.md](./architecture/backend.md) |
| **Realtime Service** | [docs/architecture/realtime-service.md](./architecture/realtime-service.md) |
| **API Layer** | [docs/architecture/api-layer.md](./architecture/api-layer.md) |
| **Deployment & CI/CD** | [docs/deployment.md](./deployment.md) |

## Architecture

```
┌──────────────┐     WebSocket      ┌──────────────────┐     SSH/TCP      ┌──────────────┐
│   Browser    │ ◄────────────────► │  Realtime Service│ ◄────────────────► │  Remote      │
│   (Next.js)  │    ws://:8081      │  (Go)            │   SSH/RDP/VNC    │  Machine     │
└──────────────┘                    └────────┬─────────┘                └──────────────┘
                                             │
                                             │ HTTP/REST
                                             ▼
                                    ┌──────────────────┐
                                    │  API Layer       │
                                    │  (Go, :8082)     │
                                    └──────────────────┘
                                             │
                                    ┌────────▼─────────┐
                                    │  Storage         │
                                    │  (SQLite/PG)     │
                                    └──────────────────┘

┌──────────────┐     OIDC         ┌──────────────┐
│   Browser    │ ◄───────────────► │  Keycloak    │
│              │    :8083          │  (IdP)       │
└──────────────┘                   └──────────────┘
```

## Services

| Service | Port | Tech | Description |
|---------|------|------|-------------|
| **Web (Frontend)** | 3000 | Next.js 16, React 19, TypeScript, Tailwind CSS, xterm.js | Web terminal UI |
| **Realtime Service** | 8081 | Go 1.22+, gorilla/websocket, golang.org/x/crypto/ssh | WebSocket connections, SSH/RDP/VNC proxy |
| **API Layer** | 8082 | Go 1.22+, SQLite/PostgreSQL | REST API for history, sessions, settings |
| **Keycloak** | 8083 | Keycloak 25.0 | OIDC identity provider |

## Tech Stack

### Frontend

| Component | Technology |
|-----------|------------|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript 5+ |
| UI | Tailwind CSS 4, xterm.js + addons |
| State | Zustand (stores), React Query (server state) |
| Auth | OIDC (Keycloak), Auth Code + PKCE |
| Linting | Biome |

### Backend

| Component | Technology |
|-----------|------------|
| Language | Go 1.22+ |
| HTTP | net/http (stdlib) + Go 1.22+ routing |
| WebSocket | gorilla/websocket |
| SSH | golang.org/x/crypto/ssh |
| PTY | github.com/creack/pty |
| Auth | JWT (lestrrat-go/jwx), OIDC |
| Logging | go.uber.org/zap |
| Metrics | prometheus/client_golang |
| Database | SQLite (v1), PostgreSQL (v2+) |
| Migrations | golang-migrate/migrate |

## Project Structure

```
cli-terminal/
├── apps/
│   ├── web/                    # Next.js frontend
│   │   ├── src/
│   │   │   ├── app/            # Next.js App Router (pages, layout)
│   │   │   ├── components/     # React components
│   │   │   ├── hooks/          # Custom React hooks
│   │   │   ├── lib/            # Utilities (API client, WebSocket, OIDC)
│   │   │   ├── stores/         # Zustand stores (auth, sessions, UI)
│   │   │   └── types/          # TypeScript types
│   │   ├── package.json
│   │   ├── next.config.ts
│   │   ├── biome.json
│   │   ├── .dockerignore
│   │   └── tsconfig.json
│   │
│   ├── backend/                # Core backend (Go)
│   │   ├── Dockerfile
│   │   └── .dockerignore
│   ├── realtime/               # NEW: WebSocket service
│   └── api/                    # NEW: REST API service
│
├── docs/
│   ├── architecture/           # Per-service architecture docs
│   │   ├── backend.md
│   │   ├── frontend.md
│   │   ├── realtime-service.md
│   │   └── api-layer.md
│   └── tasks/                  # Implementation tasks
│       ├── backend/            # Backend tasks (01-07)
│       └── frontend/           # Frontend tasks (01-10)
│
├── docker-compose.yml          # Docker services
├── turbo.json                  # Turborepo config
├── pnpm-workspace.yaml         # pnpm workspace
├── package.json                # Root package.json
└── .env.example                # Environment variables template
```

## Development Workflow

### Prerequisites

- Go 1.22+
- Node.js 18+
- pnpm 8+
- Docker (optional)

### Setup

```bash
# Install dependencies
pnpm install

# Copy env files
cp .env.example .env
cp apps/web/.env.example apps/web/.env.local
```

### Run locally

```bash
# Run all services
pnpm run dev

# Run only frontend
cd apps/web && pnpm run dev

# Run only backend
cd apps/backend && go run cmd/server/main.go
```

### Run with Docker

```bash
# Build and start
pnpm run docker:build
pnpm run docker:up

# Logs
pnpm run docker:logs

# Stop
pnpm run docker:down
```

### Build

```bash
# Build all apps
pnpm run build:all

# Build frontend only
cd apps/web && pnpm run build

# Build backend only
cd apps/backend && go build -o dist/server cmd/server/main.go
```

### Lint & Format

```bash
# Lint all apps
pnpm run lint

# Format all apps
pnpm run format

# Format frontend only
npx biome format --write .

# Format backend only
cd apps/backend && gofmt -w .
```

### Test

```bash
# Test all apps
pnpm run test

# Test frontend only
cd apps/web && pnpm run test

# Test backend only
cd apps/backend && go test ./... -v
```

## Coding Conventions

### Go (Backend)

- **Formatting:** `gofmt` (standard), `goimports` for imports
- **Naming:** Go idiomatic — camelCase for exports, PascalCase for public
- **Error handling:** Explicit error checking, no panics in production code
- **Structure:** `internal/` for private packages, `pkg/` for shared
- **Handlers:** Thin handlers, thick services
- **Logging:** Structured with zap, use `Infow` for key-value pairs
- **Context:** Always pass context, respect timeouts
- **Tests:** Table-driven tests in `_test.go` files

### TypeScript (Frontend)

- **Formatting:** Biome (`npx biome format --write .`)
- **Linting:** Biome (`npx biome lint .`)
- **Naming:** camelCase for variables/functions, PascalCase for components/types
- **Components:** Functional components with hooks, `'use client'` for client components
- **Types:** Strict TypeScript, no `any`, use proper interfaces
- **State:** Zustand for client state, React Query for server state
- **Auth:** Tokens in memory (Zustand), never localStorage

### Git

- **Branches:** `feature/xxx`, `fix/xxx`, `refactor/xxx`
- **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`)
- **PRs:** Squash merge, descriptive title and body

## Security Practices

### Authentication

- **Protocol:** OIDC (OpenID Connect) via Keycloak
- **Flow:** Auth Code + PKCE (never Implicit flow)
- **Tokens:** Access token (JWT) + Refresh token
- **Storage:** Tokens in memory only (Zustand store), NEVER localStorage
- **Transport:** HTTPS/WSS only in production

### Backend

- **JWT validation:** Signature + exp + iss + aud checks
- **JWKS caching:** Cache keys, refresh on rotate
- **Password hashing:** Argon2 (Keycloak handles this)
- **CORS:** Strict origin allow-list
- **Rate limiting:** Configurable per endpoint
- **Input validation:** All user input validated before processing

### Frontend

- **XSS prevention:** Next.js auto-escapes JSX, no `dangerouslySetInnerHTML`
- **CSRF:** Keycloak handles CSRF via state parameter
- **Token exposure:** No tokens in URL logs (use HTTPS)
- **CSP:** Content Security Policy headers

## API Conventions

### REST (API Layer)

- **Base URL:** `/api/v1`
- **Response format:**
  ```json
  {
    "data": { ... },
    "meta": { "total": 42, "page": 1 },
    "error": null
  }
  ```
- **Error format:**
  ```json
  {
    "data": null,
    "meta": null,
    "error": {
      "code": "NOT_FOUND",
      "message": "Resource not found",
      "details": { "id": "123" }
    }
  }
  ```
- **Auth:** `Authorization: Bearer <jwt>` header

### WebSocket (Realtime Service)

- **URL:** `ws://host:8081/ws/ssh|vnc|rdp?token=<jwt>`
- **Client → Server (TextMessage):**
  ```json
  { "type": "connect" | "input" | "resize" | "disconnect", "payload": { ... } }
  ```
- **Server → Client (BinaryMessage):** Terminal output bytes
- **Server → Client (TextMessage):** Control messages (`connected`, `error`, `disconnected`)

## Deployment

### Docker Images

| Service | Image | Port | Dockerfile |
|---------|-------|------|------------|
| **Backend** | `ghcr.io/<repo>/backend` | 8080 | `apps/backend/Dockerfile` |
| **Web** | `ghcr.io/<repo>/web` | 3000 | `apps/web/Dockerfile` |

**Теги:**
- `1.0.0` — точная версия (при релизе)
- `latest` — последний релиз
- `build` / `scan` — CI (не публикуется)

**Версионирование:** SemVer без префикса `v` (например: `1.0.0`, `1.1.0`, `1.0.1`)

**Информация:** [docs/deployment.md](./deployment.md)

### Docker Compose (Local)

```yaml
services:
  web:           # :3000  - Next.js frontend
  realtime:      # :8081  - WebSocket service
  api:           # :8082  - REST API
  keycloak:      # :8083  - OIDC provider
```

### Kubernetes (Production)

- **Deployments:** 1 per service, HPA for auto-scaling
- **Services:** ClusterIP internal, Ingress external
- **Config:** ConfigMaps + Secrets
- **Storage:** PersistentVolume for SQLite (API Layer)
- **TLS:** cert-manager for automatic HTTPS

### CI/CD (GitHub Actions)

**CI Pipeline** (push/PR в main, master, develop):
```
lint → format → build → test → docker-build → docker-test → security
```

**Release Pipeline** (push тега `1.*.*` на main):
```
version → docker-release (GHCR) → github-release
```

**Security Scanning:**
- `pnpm audit` — JS-зависимости
- `govulncheck` — Go-зависимости
- Trivy — Docker-образы (CRITICAL, HIGH)

Подробности: [docs/deployment.md](./deployment.md)

## Roadmap

### MVP (Current)

- [x] WebSocket SSH terminal
- [x] Next.js frontend
- [x] Go backend (monolith)
- [x] Docker setup
- [ ] Split backend → Realtime + API Layer
- [ ] Keycloak OIDC auth
- [ ] RDP/VNC support
- [ ] Multi-tab terminal
- [ ] Connection history

### v1.0

- [ ] SQLite persistence
- [ ] Session logging
- [ ] Hotkeys (Ctrl+C, Ctrl+V, Tab)
- [ ] Favorites
- [ ] NoVNC integration

### v2.0

- [ ] PostgreSQL migration
- [ ] User management
- [ ] RBAC (roles)
- [ ] Audit logs
- [ ] Kubernetes deployment

### v3.0

- [ ] Multi-instance support
- [ ] Redis session store
- [ ] LDAP/AD integration
- [ ] MFA (TOTP, WebAuthn)
- [ ] Web terminal sharing

## Quick Reference

### Docker Commands

```bash
# Build & start all services
pnpm run docker:build && pnpm run docker:up

# View logs
pnpm run docker:logs

# Stop services
pnpm run docker:down

# Create release (builds + publishes Docker images)
git tag 1.0.0 && git push origin 1.0.0
```

### Key Commands

```bash
# Start everything
pnpm run dev

# Start Docker
pnpm run docker:up

# Run Keycloak setup (first time)
# 1. docker compose up keycloak
# 2. Open http://localhost:8083/auth/admin/
# 3. Login: admin / admin
# 4. Create realm: cli-terminal
# 5. Create client: api-layer (confidential, Standard flow)
# 6. Create user: admin / password
# 7. Copy client secret
```

### Key Files

```
AGENTS.md              ← You are here (AI agent instructions)
docs/ARCHITECTURE.md   ← This file (project overview)
docs/deployment.md     ← Docker & CI/CD guide
docs/architecture/     ← Per-service architecture docs
docs/tasks/            ← Implementation tasks
apps/web/              ← Frontend
apps/web/Dockerfile    ← Web Docker image
apps/backend/          ← Backend
apps/backend/Dockerfile← Backend Docker image
docker-compose.yml     ← Docker services
.github/workflows/     ← CI/CD pipelines
turbo.json             ← Turborepo config
```

### Environment Variables

```bash
# Frontend (apps/web/.env.local)
NEXT_PUBLIC_API_URL=http://localhost:8082
NEXT_PUBLIC_REALTIME_URL=ws://localhost:8081
NEXT_PUBLIC_OIDC_ISSUER_URL=http://localhost:8083/auth/realms/cli-terminal
NEXT_PUBLIC_OIDC_CLIENT_ID=api-layer
NEXT_PUBLIC_OIDC_REDIRECT_URI=http://localhost:3000/auth/callback

# Realtime Service
SERVER_HOST=0.0.0.0
SERVER_PORT=8081
OIDC_ISSUER_URL=http://localhost:8083/auth/realms/cli-terminal
OIDC_JWKS_URL=http://localhost:8083/auth/realms/cli-terminal/protocol/openid-connect/certs

# API Layer
SERVER_HOST=0.0.0.0
SERVER_PORT=8082
STORE_TYPE=sqlite
SQLITE_PATH=/data/data.db
```
