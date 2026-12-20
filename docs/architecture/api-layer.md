# Архитектура API Layer

## Описание

API Layer — stateless REST-сервис на Go, который обрабатывает HTTP-запросы для управления историей подключений, метаданными сессий и административными операциями. Не работает с WebSocket — это чистый REST API.

**Ключевое отличие от Realtime сервиса:** API Layer — stateless, обрабатывает короткоживущие HTTP-запросы/ответы. Realtime Service — stateful, управляет long-lived WebSocket-соединениями.

## Стек технологий

| Компонент | Технология | Обоснование |
|-----------|------------|-------------|
| Язык | Go 1.22+ | Высокая производительность, кросс-компиляция |
| HTTP-фреймворк | `net/http` (stdlib) + Go 1.22+ routing | Минимум зависимостей |
| Хранение | In-memory → SQLite → PostgreSQL | Эволюция от MVP к продакшену |
| Логирование | `go.uber.org/zap` | Структурированное логирование |
| Миграции | `golang-migrate/migrate` | SQL migrations для PostgreSQL |
| Мониторинг | `prometheus/client_golang` | Метрики |

## Структура проекта

```
apps/api/
├── cmd/
│   └── server/
│       └── main.go              # Точка входа
├── internal/
│   ├── config/
│   │   └── config.go            # Конфигурация
│   ├── handler/
│   │   ├── history.go           # REST handlers для истории
│   │   ├── session.go           # REST handlers для сессий
│   │   ├── settings.go          # REST handlers для настроек
│   │   └── health.go            # /health endpoint
│   ├── store/
│   │   ├── history.go           # CRUD для истории подключений
│   │   ├── session.go           # CRUD для сессий
│   │   └── settings.go          # CRUD для настроек
│   ├── model/
│   │   ├── connection.go        # Модель ConnectionRecord
│   │   ├── session.go           # Модель SessionMetadata
│   │   └── settings.go          # Модель Settings
│   ├── logger/
│   │   └── logger.go            # Инициализация zap
│   └── metrics/
│       └── metrics.go           # Prometheus метрики
├── migrations/
│   ├── 001_create_connections.up.sql
│   ├── 001_create_connections.down.sql
│   ├── 002_create_sessions.up.sql
│   └── 002_create_sessions.down.sql
├── Dockerfile
├── go.mod
└── go.sum
```

## Архитектура

### Общая схема

```
┌──────────┐     HTTP/JSON      ┌──────────────────┐
│  Браузер │ ◄───────────────► │  API Layer        │
│          │                    │  (порт 8082)      │
└──────────┘                    └────────┬──────────┘
                                         │
                                   ┌─────▼─────┐
                                   │  Storage  │
                                   │ (SQLite/  │
                                   │ PostgreSQL)│
                                   └───────────┘
```

### REST Endpoints

#### История подключений

| Method | Endpoint | Описание |
|--------|----------|----------|
| `GET` | `/api/v1/history` | Все записи |
| `GET` | `/api/v1/history/favorites` | Избранные записи |
| `POST` | `/api/v1/history/log` | Записать подключение |
| `POST` | `/api/v1/history/:id/toggle-favorite` | Переключить избранное |
| `DELETE` | `/api/v1/history/:id` | Удалить запись |

#### Сессии

| Method | Endpoint | Описание |
|--------|----------|----------|
| `GET` | `/api/v1/sessions` | Активные сессии |
| `GET` | `/api/v1/sessions/:id/logs` | Логи сессии |
| `DELETE` | `/api/v1/sessions/:id` | Закрыть сессию |

#### Настройки

| Method | Endpoint | Описание |
|--------|----------|----------|
| `GET` | `/api/v1/settings` | Получить настройки |
| `PUT` | `/api/v1/settings` | Обновить настройки |

#### Health

| Method | Endpoint | Описание |
|--------|----------|----------|
| `GET` | `/health` | Health check |
| `GET` | `/ready` | Readiness check |

### Модель данных

#### ConnectionRecord

```go
type ConnectionRecord struct {
    ID             string    `json:"id"`
    Host           string    `json:"host"`
    Port           int       `json:"port"`
    User           string    `json:"user"`
    Type           string    `json:"type"` // ssh, vnc, rdp
    Favorite       bool      `json:"favorite"`
    LastConnected  time.Time `json:"last_connected"`
    ConnectedCount int       `json:"connected_count"`
    CreatedAt      time.Time `json:"created_at"`
    UpdatedAt      time.Time `json:"updated_at"`
}
```

#### SessionMetadata

```go
type SessionMetadata struct {
    ID        string    `json:"id"`
    Type      string    `json:"type"`     // ssh, vnc, rdp
    Host      string    `json:"host"`
    Port      int       `json:"port"`
    User      string    `json:"user"`
    Status    string    `json:"status"`   // active, closed, error
    CreatedAt time.Time `json:"created_at"`
    EndedAt   time.Time `json:"ended_at"`
}
```

#### Settings

```go
type Settings struct {
    ID            string `json:"id"`
    Theme         string `json:"theme"`          // dark, light
    FontSize      int    `json:"font_size"`      // 12-24
    FontFamily    string `json:"font_family"`    // monospace
    TermColor     string `json:"term_color"`     // xterm color scheme
    MaxTabs       int    `json:"max_tabs"`       // max concurrent tabs
    AutoReconnect bool   `json:"auto_reconnect"` // reconnect on disconnect
    CreatedAt     time.Time `json:"created_at"`
    UpdatedAt     time.Time `json:"updated_at"`
}
```

### Слой хранения (Store Layer)

**Подход:** Абстракция хранилища через интерфейс. По умолчанию — in-memory, для продакшена — PostgreSQL.

```go
// store/history.go
type HistoryStore interface {
    Add(record *ConnectionRecord) (*ConnectionRecord, error)
    GetAll() ([]ConnectionRecord, error)
    GetFavorites() ([]ConnectionRecord, error)
    GetByID(id string) (*ConnectionRecord, error)
    ToggleFavorite(id string) (*ConnectionRecord, error)
    Delete(id string) error
    Clear() error
}

// В реализации:
type InMemoryStore struct {
    mu       sync.RWMutex
    records  map[string]*ConnectionRecord
    maxItems int
}

type PostgreSQLStore struct {
    db *sql.DB
}
```

### Request/Response формат

#### Единый формат ответа

```json
{
  "data": { ... },
  "meta": {
    "total": 42,
    "page": 1,
    "perPage": 20
  },
  "error": null
}
```

#### Единый формат ошибки

```json
{
  "data": null,
  "meta": null,
  "error": {
    "code": "NOT_FOUND",
    "message": "Connection record not found",
    "details": {
      "id": "conn_123"
    }
  }
}
```

### Middleware

| Middleware | Назначение |
|------------|------------|
| `Logger` | Логирование запросов (метод, path, status, duration) |
| `Recover` | Panic recovery → 500 error |
| `CORS` | CORS headers (future) |
| `RateLimit` | Rate limiting по IP (future) |
| `Auth` | JWT validation (future) |

```go
func (s *Server) setupMiddleware() {
    s.router.Use(middleware.Logger)
    s.router.Use(middleware.Recover)
    // s.router.Use(middleware.CORS)    // future
    // s.router.Use(middleware.RateLimit) // future
    // s.router.Use(middleware.Auth)      // future
}
```

## Хранение данных (эволюция)

### Фаза 1: In-memory (MVP)

```go
type InMemoryStore struct {
    mu       sync.RWMutex
    records  map[string]*ConnectionRecord
}
```

- Данные в map[string]*ConnectionRecord
- При перезапуске — данные теряются
- Быстро, просто, без зависимостей

### Фаза 2: SQLite (v1)

```go
type SQLiteStore struct {
    db *sql.DB
}
```

- SQLite файл на диске
- Данные сохраняются между перезапусками
- Один инстанс, single-file

**Миграция:**
```sql
-- 001_create_connections.up.sql
CREATE TABLE connections (
    id TEXT PRIMARY KEY,
    host TEXT NOT NULL,
    port INTEGER NOT NULL,
    user TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('ssh', 'vnc', 'rdp')),
    favorite BOOLEAN NOT NULL DEFAULT FALSE,
    last_connected TEXT NOT NULL,
    connected_count INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX idx_connections_last_connected ON connections(last_connected DESC);
CREATE INDEX idx_connections_favorite ON connections(favorite);
```

### Фаза 3: PostgreSQL (v2+)

```go
type PostgreSQLStore struct {
    db *sql.DB
}
```

- Клиент-серверная БД
- Multiple API instances
- Подключение через connection pool

**Дополнительные таблицы:**
```sql
-- sessions
CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    host TEXT NOT NULL,
    port INTEGER NOT NULL,
    user TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    ended_at TEXT
);

-- session_logs (audit trail)
CREATE TABLE session_logs (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id),
    event_type TEXT NOT NULL,
    data TEXT,
    created_at TEXT NOT NULL
);
```

## Конфигурация

| Переменная | По умолчанию | Описание |
|------------|--------------|----------|
| `SERVER_HOST` | `0.0.0.0` | Адрес bind |
| `SERVER_PORT` | `8082` | Порт REST API |
| `STORE_TYPE` | `memory` | `memory`, `sqlite`, `postgresql` |
| `SQLITE_PATH` | `data.db` | Путь к SQLite файлу |
| `DATABASE_URL` | — | PostgreSQL connection string |
| `LOG_LEVEL` | `info` | Уровень логирования |
| `API_VERSION` | `v1` | Версия API |

## Безопасность

| Мера | Статус | Комментарий |
|------|--------|-------------|
| CORS | Future | Allow-list origin'ов |
| Rate limiting | Future | По IP, 100 req/min |
| JWT Auth | Future | API key для фронтенда |
| SQL injection | ✅ | Prepared statements |
| Input validation | ✅ | Валидация всех полей |
| HTTPS | Future | TLS termination |

## Мониторинг

### Prometheus метрики

| Метрика | Тип | Описание |
|---------|-----|----------|
| `http_requests_total` | Counter | Запросов по методу и endpoint |
| `http_request_duration_seconds` | Histogram | Длительность запросов |
| `http_response_size_bytes` | Histogram | Размер ответов |
| `store_operations_total` | Counter | Операций хранилища по типу |
| `store_errors_total` | Counter | Ошибок хранилища |

### Логирование запросов

```
[INFO] 2024-12-21 00:00:00 GET /api/v1/history 200 1.2ms
[INFO] 2024-12-21 00:00:01 POST /api/v1/history/log 201 3.4ms
[ERROR] 2024-12-21 00:00:02 GET /api/v1/history/invalid-id 404 0.1ms
```

## Развёртывание

### Docker Compose

```yaml
services:
  api:
    build: ./apps/api
    ports:
      - "8082:8082"
    environment:
      - STORE_TYPE=sqlite
      - SQLITE_PATH=/data/data.db
      - LOG_LEVEL=info
    volumes:
      - api-data:/data
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "wget", "-q", "-O-", "http://localhost:8082/health"]
      interval: 10s
      timeout: 5s
      retries: 3

volumes:
  api-data:
```

### Kubernetes (future)

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api-layer
spec:
  replicas: 3
  selector:
    matchLabels:
      app: api
  template:
    spec:
      containers:
        - name: api
          image: cli-terminal/api:latest
          ports:
            - containerPort: 8082
          resources:
            requests:
              memory: "32Mi"
              cpu: "50m"
            limits:
              memory: "128Mi"
              cpu: "200m"
---
apiVersion: v1
kind: Service
metadata:
  name: api-layer
spec:
  selector:
    app: api
  ports:
    - port: 8082
      targetPort: 8082
  type: ClusterIP
```

## Взаимодействие с фронтендом

```
┌──────────┐     HTTP/JSON       ┌──────────────────┐
│  Браузер │ ◄────────────────► │  API Layer        │
│          │                     │  (REST)           │
│          │                     │                   │
│  ┌───────▼───────┐            │                   │
│  │ GET /history  │            │                   │
│  │ GET /favorites│            │                   │
│  │ POST /log     │            │                   │
│  │ DELETE /:id   │            │                   │
│  └───────────────┘            │                   │
└───────────────────────────────┴───────────────────┘
```

Фронтенд делает REST-запросы к API Layer для:
- Загрузки истории подключений
- Управления избранным
- Логирования новых подключений
- Получения активных сессий

## Roadmap

| Фаза | Задачи |
|------|--------|
| MVP | In-memory store, history CRUD, health check |
| v1 | SQLite, session logs, pagination |
| v2 | PostgreSQL, migrations, connection pool |
| v3 | Auth (JWT), CORS, rate limiting |
| v4 | Webhook notifications, export/import |

## Сравнение сервисов

| Характеристика | API Layer | Realtime Service |
|----------------|-----------|------------------|
| Протокол | HTTP/REST | WebSocket |
| Жизненный цикл | Короткий запрос | Long-lived соединение |
| Состояние | Stateless | Stateful (сессии) |
| Порт | 8082 | 8081 |
| Хранение | SQLite/PostgreSQL | In-memory (сессии) |
| Назначение | Метаданные, история | Streaming данных |
| Масштабирование | Горизонтальное (stateless) | Sticky sessions |
