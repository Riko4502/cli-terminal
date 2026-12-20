# AGENTS.md — CLI Terminal Project

## Context

**CLI Terminal** — веб-терминал для подключения к удалённым серверам через SSH, RDP и VNC. Монорепо на Turborepo + pnpm workspaces.

**Ты — AI agent, работающий с этим проектом.** Этот файл — твой главный источник контекста. Он ссылается на детальную документацию и задаёт правила работы.

---

## Documentation Map

| Документ | Где | Для чего |
|----------|-----|----------|
| **ARCHITECTURE.md** | [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | Общий обзор проекта, сервисы, workflow |
| **Frontend** | [`docs/architecture/frontend.md`](./docs/architecture/frontend.md) | Архитектура фронтенда, подходы, протоколы |
| **Backend** | [`docs/architecture/backend.md`](./docs/architecture/backend.md) | Архитектура бэкенда, Session Hub, Proxy |
| **Realtime** | [`docs/architecture/realtime-service.md`](./docs/architecture/realtime-service.md) | WebSocket сервис, Session Hub, Bridge |
| **API Layer** | [`docs/architecture/api-layer.md`](./docs/architecture/api-layer.md) | REST сервис, хранилища, middleware |
| **Backend Tasks** | [`docs/tasks/backend/`](./docs/tasks/backend/) | Задачи по бэкенду (01-07) |
| **Frontend Tasks** | [`docs/tasks/frontend/`](./docs/tasks/frontend/) | Задачи по фронтенду (01-10) |

**Правило:** Перед началом работы читай соответствующий файл из документации. Не угадывай архитектуру — читай.

---

## Project Structure

```
cli-terminal/
├── apps/
│   ├── web/                    # Next.js frontend (port 3000)
│   │   ├── src/
│   │   │   ├── app/            # Next.js App Router
│   │   │   ├── components/     # React компоненты
│   │   │   ├── hooks/          # Кастомные хуки
│   │   │   ├── lib/            # Утилиты (API, WebSocket, OIDC)
│   │   │   ├── stores/         # Zustand stores
│   │   │   └── types/          # TypeScript типы
│   │   ├── biome.json
│   │   └── package.json
│   │
│   ├── backend/                # Legacy (deprecated)
│   ├── realtime/               # WebSocket service (port 8081)
│   │   ├── cmd/server/
│   │   └── internal/
│   │       ├── config/
│   │       ├── handler/
│   │       ├── session/
│   │       ├── proxy/
│   │       └── middleware/
│   │
│   └── api/                    # REST API service (port 8082)
│       ├── cmd/server/
│       └── internal/
│           ├── config/
│           ├── handler/
│           ├── store/
│           ├── model/
│           └── middleware/
│
├── docs/
│   ├── ARCHITECTURE.md         # ← Общий обзор (читай первым)
│   ├── architecture/           # ← Детали по сервисам
│   └── tasks/                  # ← Задачи для реализации
│
├── docker-compose.yml          # Docker services
├── turbo.json                  # Turborepo config
├── pnpm-workspace.yaml         # pnpm workspace
└── package.json                # Root package.json
```

---

## Services

| Service | Port | Tech | Docs |
|---------|------|------|------|
| **Web** | 3000 | Next.js 16, React 19, TS, Tailwind, xterm.js | [frontend.md](./docs/architecture/frontend.md) |
| **Realtime** | 8081 | Go 1.22+, gorilla/websocket, SSH | [realtime-service.md](./docs/architecture/realtime-service.md) |
| **API Layer** | 8082 | Go 1.22+, SQLite/PG, REST | [api-layer.md](./docs/architecture/api-layer.md) |
| **Keycloak** | 8083 | Keycloak 25.0 | OIDC IdP |

---

## Working Rules

### 1. Always Read Before Writing

```
Запрос → Читаю docs/architecture/ → Читаю docs/tasks/ → Пишу код
```

- Перед изменением файла — читай его полностью
- Перед реализацией задачи — читай соответствующий `docs/tasks/XXX.md`
- Перед архитектурным решением — читай `docs/architecture/XXX.md`
- Если документация устарела — обновляй её вместе с кодом

### 2. Follow Architecture

- **Frontend:** Next.js App Router, TypeScript strict, Zustand stores, React Query
- **Backend:** Thin handlers, thick services, structured logging, explicit error handling
- **Auth:** OIDC via Keycloak, JWT validation, tokens in memory only
- **API:** `/api/v1` prefix, unified response format, Bearer token auth

### 3. Security-First Mindset

**Безопасность — приоритет №1.** Этот проект работает с удалёнными серверами и передаёт чувствительные данные (пароли, SSH ключи, терминальный вывод).

#### Zero-Trust Principles

| Принцип | Реализация |
|---------|------------|
| **Никому не доверять** | Все запросы проверяют авторизацию |
| **Минимальные привилегии** | Пользователь видит только свои сессии |
| **Defense in depth** | 3 уровня защиты: OIDC → JWT → session ownership |
| **Secure by default** | Безопасные значения по умолчанию |

#### Security Rules (NON-NEGOTIABLE)

```
❌ Никогда не хранить пароли в логах
❌ Никогда хранить токены в localStorage
❌ Никогда передавать пароли в URL
❌ Никогда использовать Implicit OIDC flow
❌ Никогда игнорировать JWT validation
❌ Никогда не коммитить секреты (ключи, пароли, client_secret)
✅ Всегда использовать HTTPS/WSS в production
✅ Всегда валидировать входные данные
✅ Всегда проверять ownership сессий
✅ Всегда использовать prepared statements
✅ Всегда проверять JWT: signature + exp + iss + aud
✅ Всегда удалять пароли из памяти после сессии
```

#### Password Handling

```
✅ Хранить в памяти (Go struct, JS variable)
✅ Шифровать при передаче (TLS/WSS)
✅ Удалять из памяти после использования
✅ Не логировать
✅ Не передавать в URL

❌ localStorage
❌ Cookies
❌ URL params
❌ Server logs
❌ Browser history
```

#### Token Storage

```
✅ Zustand store (memory) — фронтенд
✅ Go variable (memory) — бэкенд
✅ Refresh token rotation
✅ Short-lived access tokens (5 min)

❌ localStorage
❌ sessionStorage
❌ Cookies (XSS risk)
```

#### Input Validation

```
Все входные данные проходят валидацию:
- Host: valid IP or hostname
- Port: 1-65535
- User: no shell metacharacters
- Password: length check only (hashing on server)
- WebSocket messages: schema validation
- REST body: type + range validation
```

---

## Coding Conventions

### Go (Backend)

```go
// ✅ Thin handlers, thick services
func (h *Handler) Handle(w http.ResponseWriter, r *http.Request) {
    params := h.parseParams(r)      // Parse
    result, err := h.service.Do(params) // Delegate
    h.respond(w, result, err)        // Respond
}

// ✅ Explicit error handling
if err != nil {
    return nil, errors.Wrap(err, "failed to connect")
}

// ✅ Structured logging
logger.Infow("session created",
    "sessionID", id,
    "user", user,
    "host", host,
)

// ✅ Context with timeout
ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
defer cancel()
```

### TypeScript (Frontend)

```typescript
// ✅ Strict types, no 'any'
interface ConnectionParams {
    host: string;
    port: number;
    user: string;
    type: 'ssh' | 'vnc' | 'rdp';
}

// ✅ Functional components with hooks
export function Terminal({ tabId, host }: TerminalProps) {
    const term = useRef<XTerm>(null);
    const { accessToken } = useAuthStore();
    
    useEffect(() => {
        // Setup
        return () => cleanup;
    }, [tabId, host]);
}

// ✅ 'use client' for client components
'use client';

// ✅ Tokens in memory, never localStorage
const { accessToken } = useAuthStore(); // ✅
localStorage.getItem('token');           // ❌
```

### Git

```
Branches: feature/xxx, fix/xxx, refactor/xxx
Commits:  feat: add SSH proxy
          fix: handle WS disconnect
          docs: update architecture
          chore: update dependencies
```

---

## How to Implement Tasks

### Task Workflow

```
1. Читаю docs/tasks/{backend,frontend}/XXX.md
2. Читаю docs/architecture/XXX.md (если нужно)
3. Читаю файлы, которые нужно изменить
4. Реализую изменения
5. Обновляю документацию если нужно
6. Проверяю чек-лист из задачи
```

### Task Status

| Статус | Значение |
|--------|----------|
| ⏳ Не начато | Задача в очереди |
| 🔨 В работе | Реализую сейчас |
| ✅ Завершено | Готово, проверено |

### Task Priority

| Приоритет | Значение |
|-----------|----------|
| 🔴 Критический | Без этого ничего не работает |
| 🟡 Высокий | Важно, но можно временно обойти |
| 🟢 Средний | Удобно, но не обязательно |

---

## Common Patterns

### Adding a New API Endpoint

```
1. Читаю docs/architecture/api-layer.md
2. Добавляю model в internal/model/
3. Добавляю handler в internal/handler/
4. Добавляю middleware если нужно (auth, rate limit)
5. Регистрирую route в server.go
6. Добавляю Swagger аннотации
7. Пишу тесты
8. Обновляю docs/ если нужно
```

### Adding a New Frontend Page

```
1. Читаю docs/architecture/frontend.md
2. Создаю page в src/app/{path}/page.tsx
3. Создаю компоненты в src/components/
4. Добавляю hooks в src/hooks/ если нужно
5. Добавляю типы в src/types/
6. Добавляю в Auth Guard protected paths
7. Проверяю через Biome
```

### Adding a New Backend Service

```
1. Читаю docs/architecture/backend.md
2. Создаю internal/{service}/
3. Добавляю config, handler, store
4. Добавляю middleware
5. Регистрирую в main.go
6. Пишу тесты
7. Добавляю Docker volume если нужно
```

---

## Security Checklist

Перед каждым PR проверяй:

- [ ] Нет секретов в коде (пароли, ключи, tokens)
- [ ] Токены хранятся в памяти, не в localStorage
- [ ] JWT валидируется (signature + exp + iss + aud)
- [ ] Входные данные валидируются
- [ ] Пароли не логируются
- [ ] Prepared statements для SQL
- [ ] CORS настроен строго
- [ ] HTTPS/WSS для production
- [ ] Session ownership check
- [ ] Нет `any` в TypeScript
- [ ] Нет `InsecureIgnoreHostKey()` в production SSH

---

## Quick Commands

```bash
# Development
pnpm install                    # Setup
pnpm run dev                    # All services
pnpm run docker:up              # Docker services

# Per-service
cd apps/web && pnpm run dev     # Frontend
cd apps/realtime && go run cmd/server/main.go  # Realtime
cd apps/api && go run cmd/server/main.go       # API

# Quality
pnpm run lint                   # All linting
pnpm run format                 # All formatting
cd apps/web && npx biome check .  # Frontend lint
cd apps/backend && go test ./...  # Backend tests

# Docker
pnpm run docker:build           # Build images
pnpm run docker:logs            # View logs
pnpm run docker:down            # Stop services
```

---

## Environment Variables

### Frontend (`apps/web/.env.local`)

```env
NEXT_PUBLIC_API_URL=http://localhost:8082
NEXT_PUBLIC_REALTIME_URL=ws://localhost:8081
NEXT_PUBLIC_OIDC_ISSUER_URL=http://localhost:8083/auth/realms/cli-terminal
NEXT_PUBLIC_OIDC_CLIENT_ID=api-layer
NEXT_PUBLIC_OIDC_REDIRECT_URI=http://localhost:3000/auth/callback
```

### Realtime Service

```env
SERVER_HOST=0.0.0.0
SERVER_PORT=8081
OIDC_ISSUER_URL=http://localhost:8083/auth/realms/cli-terminal
OIDC_JWKS_URL=http://localhost:8083/auth/realms/cli-terminal/protocol/openid-connect/certs
```

### API Layer

```env
SERVER_HOST=0.0.0.0
SERVER_PORT=8082
STORE_TYPE=sqlite
SQLITE_PATH=/data/data.db
```

### Keycloak

```env
KEYCLOAK_ADMIN=admin
KEYCLOAK_ADMIN_PASSWORD=admin
KC_HOSTNAME=localhost
```

---

## Summary

**Ты работаешь с CLI Terminal — безопасным веб-терминалом.**

1. **Читай** `docs/ARCHITECTURE.md` для общего контекста
2. **Читай** `docs/architecture/*.md` для деталей по сервисам
3. **Читай** `docs/tasks/*.md` перед реализацией
4. **Следуй** архитектуре и практикам
5. **Приоритет №1** — безопасность (пароли, токены, валидация)
6. **Обновляй** документацию вместе с кодом
