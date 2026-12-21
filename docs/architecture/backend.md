# Архитектура бэкенда (Core Backend)

## Описание

Core Backend — это центральный сервис на Go, который отвечает за управление подключениями к удалённым машинам (SSH, RDP, VNC), сессиями, логированием и историей подключений.

## Стек технологий

| Компонент | Технология | Обоснование |
|-----------|------------|-------------|
| Язык | Go 1.22+ | Высокая производительность, горутины для concurrency, кросс-компиляция |
| HTTP-фреймворк | `net/http` (stdlib) + `gorilla/mux` или стандартный `http.ServeMux` | Минимум зависимостей, нативная поддержка Go 1.22+ routing |
| WebSocket | `gorilla/websocket` | Стабильный, широко используемый, хорошая документация |
| SSH | `golang.org/x/crypto/ssh` | Официальный пакет Go для SSH |
| PTY | `github.com/creack/pty` | Стандарт де-факто для PTY в Go |
| Логирование | `go.uber.org/zap` | Структурированное логирование с минимальным overhead |
| Конфигурация | `github.com/caarlos0/env/v10` | Чистое чтение env vars в structs |
| Тестирование | `testing` (stdlib) + `testify` | Стандартный тестинг Go |

## Структура проекта

```
apps/backend/
├── cmd/
│   └── server/
│       └── main.go              # Точка входа, инициализация, запуск сервера
├── internal/
│   ├── config/
│   │   └── config.go            # Чтение конфигурации из env vars
│   ├── errors/
│   │   └── errors.go            # Типизированные ошибки проекта
│   ├── handler/
│   │   ├── websocket.go         # WebSocket handler (SSH через WS)
│   │   ├── api.go               # REST API handler (перенаправляет в realtime)
│   │   └── health.go            # Health check endpoint
│   ├── logger/
│   │   └── logger.go            # Инициализация zap logger
│   ├── session/
│   │   ├── hub.go               # Hub — менеджер активных сессий
│   │   ├── ssh.go               # SSH сессия (golang.org/x/crypto/ssh)
│   │   ├── rdp.go               # RDP прокси
│   │   ├── vnc.go               # VNC прокси
│   │   └── session_logger.go    # Логирование событий сессий
│   ├── history/
│   │   ├── model.go             # Модель ConnectionRecord
│   │   ├── store.go             # In-memory хранилище истории
│   │   └── handler.go           # REST handler для истории
│   └── proxy/
│       ├── tcp.go               # Базовый TCP прокси
│       └── websocket.go         # WebSocket ↔ TCP bridge
├── pkg/
│   └── websocket/
│       └── client.go            # Переиспользуемый WebSocket клиент (для тестов)
├── Dockerfile
├── go.mod
├── go.sum
└── README.md
```

## Архитектурные подходы

### 1. Слой обработки (Handler Layer)

Handlers — это точка входа для HTTP/WebSocket запросов. Они не содержат бизнес-логики, только:
- Парсинг запросов
- Вызов методов сервисов (session hub, history store)
- Формирование ответов

**Подход:** Thin handlers, thick services.

```go
// Handler только парсит и вызывает
func (h *WebSocketHandler) HandleWebSocket(w http.ResponseWriter, r *http.Request) {
    conn, err := h.upgrader.Upgrade(w, r, nil)
    if err != nil {
        h.logger.Error("upgrade failed", zap.Error(err))
        return
    }
    
    // Извлечь параметры из запроса
    params, err := h.parseConnectParams(r)
    if err != nil {
        conn.Close()
        return
    }
    
    // Передать в session hub
    session, err := h.sessionHub.Create(params)
    if err != nil {
        conn.Close()
        return
    }
    
    // Настроить проброс данных
    h.proxyBridge(conn, session)
}
```

### 2. Слой сессий (Session Layer)

Session Hub управляет жизненным циклом всех активных подключений.

**Подход:** Concurrency-safe map с RWMutex. Каждая сессия — независимая горутина.

```
Hub
├── sessions map[string]*Session
├── CreateSession()  → создает сессию, запускает горутины проброса
├── CloseSession()   → отменяет контекст, закрывает соединение
├── GetSession()     → читает сессию по ID
├── ActiveCount()    → количество активных сессий
└── CleanupExpired() → периодическая очистка таймаутнутых сессий
```

**Жизненный цикл сессии:**
1. `CreateSession()` — создаёт контекст с таймаутом, инициализирует SSH/RDP/VNC соединение
2. Запускаются 2 горутины: `input` (клиент → сервер) и `output` (сервер → клиент)
3. При disconnect — `CloseSession()` отменяет контекст, закрывает все соединения
4. Сессия удаляется из Hub

### 3. Слой логирования сессий (Session Logger)

**Подход:** In-memory ring buffer на событие. Лимитированный размер, TTL-очистка.

```
SessionLogger
├── logs map[string][]SessionEvent  // sessionID → события
├── StartSession(sessionID)         // начало сессии
├── LogInput(sessionID, data)       // ввод пользователя
├── LogOutput(sessionID, data)      // вывод сервера
├── LogError(sessionID, message)    // ошибка
├── EndSession(sessionID)           // завершение сессии
├── GetLogs(sessionID)              // получить все события
└── Cleanup()                       // удаление по TTL
```

**Типы событий:**
| Тип | Описание |
|-----|----------|
| `start` | Сессия создана |
| `input` | Ввод пользователя (клавиши) |
| `output` | Вывод удалённого сервера |
| `error` | Ошибка подключения/сессии |
| `resize` | Изменение размера терминала |
| `end` | Сессия завершена |

### 4. Слой истории (History Layer)

**Подход:** In-memory store с ключом `host:port:user:type`. При перезапуске данные теряются (MVP).

```
History Store
├── Add(host, port, user, type)       → создает или обновляет запись
├── GetAll()                          → все записи, сортировка по last_connected
├── GetFavorites()                    → избранные, сортировка по connected_count
├── ToggleFavorite(recordID)          → переключить избранное
├── Delete(recordID)                  → удалить запись
└── Clear()                           → очистить всё
```

**Модель ConnectionRecord:**
```go
type ConnectionRecord struct {
    ID             string         `json:"id"`
    Host           string         `json:"host"`
    Port           int            `json:"port"`
    User           string         `json:"user"`
    Type           ConnectionType `json:"type"`   // ssh, vnc, rdp
    Favorite       bool           `json:"favorite"`
    LastConnected  time.Time      `json:"last_connected"`
    ConnectedCount int            `json:"connected_count"`
    CreatedAt      time.Time      `json:"created_at"`
}
```

> **Важно:** Пароли НЕ хранятся в истории. Только host/port/user/type.

### 5. Слой прокси (Proxy Layer)

**Подход:** Базовый TCP bridge + WebSocket-specific адаптер.

```
┌──────────┐     WebSocket      ┌──────────┐     TCP/SSH      ┌──────────┐
│  Клиент  │ ◄───────────────► │  Proxy   │ ◄───────────────► │  Сервер  │
│ (Browser)│   gorilla/websocket│ (Go)     │   SSH/RDP/VNC    │ (Remote) │
└──────────┘                    └──────────┘                   └──────────┘
```

**TCP прокси (bidirectional):**
```go
func proxy(src, dst net.Conn) {
    go func() { io.Copy(dst, src) }()
    io.Copy(dst, src)
}
```

**WebSocket ↔ TCP bridge:**
```go
// Клиент → сервер
go func() {
    for {
        _, msg, err := conn.ReadMessage()
        if err != nil { return }
        tcpConn.Write(msg.Payload)
    }
}()

// Сервер → клиент
go func() {
    buf := make([]byte, 4096)
    for {
        n, err := tcpConn.Read(buf)
        if err != nil { return }
        conn.WriteMessage(websocket.BinaryMessage, buf[:n])
    }
}()
```

## Конфигурация

Читается из environment variables через `env` package.

| Переменная | По умолчанию | Описание |
|------------|--------------|----------|
| `SERVER_HOST` | `0.0.0.0` | Адрес bind |
| `SERVER_PORT` | `8080` | Порт HTTP |
| `REALTIME_URL` | `ws://localhost:8081` | URL realtime сервиса (для проксирования) |
| `SSH_DEFAULT_PORT` | `22` | Порт SSH по умолчанию |
| `SSH_TIMEOUT` | `30` | Таймаут SSH подключения (сек) |
| `MAX_SESSIONS` | `0` | Максимум сессий (0 = без лимита) |
| `SESSION_TTL` | `3600` | TTL сессии (сек) |
| `LOG_LEVEL` | `info` | Уровень логирования |
| `HISTORY_MAX_RECORDS` | `500` | Макс записей в истории |
| `HISTORY_TTL` | `86400` | TTL логов сессий (сек) |

## Безопасность

| Мера | Статус | Комментарий |
|------|--------|-------------|
| Host key verification | MVP: `InsecureIgnoreHostKey()` | Прод: сохранять fingerprint, проверять |
| Пароли в транзите | WebSocket (ws://) | Прод: только wss:// (TLS) |
| Лимит сессий | ✅ | Конфигурируемый `MAX_SESSIONS` |
| Таймауты | ✅ | Контекст с таймаутом на каждое подключение |
| Удаление паролей | ✅ | `session.Password = ""` при закрытии |
| CORS | Не настроен | Прод: настроить allow-list origin'ов |

## Обработка ошибок

**Подход:** Типизированные ошибки с категориями.

```go
// errors/errors.go
type ErrorCode string

const (
    ErrConnection  ErrorCode = "CONNECTION_ERROR"
    ErrSession     ErrorCode = "SESSION_ERROR"
    ErrAuth        ErrorCode = "AUTH_ERROR"
    ErrTimeout     ErrorCode = "TIMEOUT_ERROR"
    ErrNotFound    ErrorCode = "NOT_FOUND"
)

type AppError struct {
    Code    ErrorCode
    Message string
    Cause   error
}

func (e *AppError) Error() string { return e.Message }
func (e *AppError) Unwrap() error { return e.Cause }
```

## Тестирование

| Уровень | Инструмент | Что тестируем |
|---------|------------|---------------|
| Unit | `testing` + `testify` | Session Hub, History Store, Session Logger |
| Integration | `net/http/httptest` | HTTP handlers, WebSocket upgrade |
| E2E | Свой скрипт | Полный цикл: connect → input → output → disconnect |

## Масштабирование (Roadmap)

| Фаза | Хранение | Масштабирование |
|------|----------|-----------------|
| MVP | In-memory map | Single instance |
| v1 | SQLite (file-based) | Single instance |
| v2 | PostgreSQL | Multiple instances, shared history |
| v3 | Redis (sessions) + PostgreSQL (history) | Horizontal scaling |

## Docker

### Dockerfile

Multi-stage build для минимизации размера образа:

| Stage | Base | Purpose |
|-------|------|---------|
| `builder` | `golang:1.22-alpine` | Компиляция с ldflags |
| `production` | `alpine:3.20` | Runtime, non-root user |

**Version injection:**
```bash
docker build \
  --build-arg VERSION=1.0.0 \
  --build-arg COMMIT_SHA=abc123 \
  -t ghcr.io/cli-terminal/backend:1.0.0 \
  ./apps/backend
```

Версия логируется при старте:
```json
{"level":"info","msg":"starting server","version":"1.0.0","commit":"abc123"}
```

**Security:**
- Non-root user (`appuser`)
- `glibc` не нужен — static binary (`CGO_ENABLED=0`)
- `.dockerignore` исключает test files и vendor

### Образ

| Параметр | Значение |
|----------|----------|
| Registry | `ghcr.io/<repo>/backend` |
| Теги | `1.0.0`, `latest` |
| Размер | ~30MB (alpine + binary) |
| Порт | 8080 |
| User | `appuser` (non-root) |

Подробности: [docs/deployment.md](../deployment.md)

## Зависимости между сервисами

```
                    ┌─────────────┐
                    │  API Layer  │
                    │  (REST)     │
                    └──────┬──────┘
                           │ HTTP
                    ┌──────▼──────┐
                    │  Backend    │
                    │  (Core)     │
                    └──────┬──────┘
                           │
              ┌────────────┼────────────┐
              │            │            │
        ┌─────▼─────┐ ┌───▼───┐ ┌─────▼─────┐
        │   SSH     │ │ RDP   │ │   VNC     │
        │  Session  │ │ Proxy │ │   Proxy   │
        └─────┬─────┘ └───┬───┘ └─────┬─────┘
              │           │           │
              ▼           ▼           ▼
         ┌─────────────────────────────┐
         │     Удалённые машины        │
         └─────────────────────────────┘
```
