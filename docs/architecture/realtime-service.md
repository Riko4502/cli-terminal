# Архитектура Realtime сервиса

## Описание

Realtime Service — отдельный сервис на Go, отвечающий за WebSocket-соединения в реальном времени. Принимает подключения от фронтенда, управляет SSH/RDP/VNC сессиями и пробрасывает данные между браузером и удалёнными машинами.

**Ключевое отличие от API Layer:** Realtime сервис работает с long-lived WebSocket-соединениями и bidirectional streaming данных. API Layer — это stateless REST для операций с историей и метаданными.

## Стек технологий

| Компонент | Технология | Обоснование |
|-----------|------------|-------------|
| Язык | Go 1.22+ | Горутины для concurrency, низкая задержка |
| WebSocket | `gorilla/websocket` | Стабильный, production-ready |
| SSH | `golang.org/x/crypto/ssh` | Официальный пакет Go для SSH |
| PTY | `github.com/creack/pty` | Стандарт для PTY в Go |
| Логирование | `go.uber.org/zap` | Структурированное логирование |
| Мониторинг | `prometheus/client_golang` | Метрики для Grafana |
| Health check | `net/http` | Стандартный endpoint |

## Структура проекта

```
apps/realtime/
├── cmd/
│   └── server/
│       └── main.go              # Точка входа
├── internal/
│   ├── config/
│   │   └── config.go            # Конфигурация
│   ├── handler/
│   │   ├── ws_ssh.go            # WebSocket handler для SSH
│   │   ├── ws_rdp.go            # WebSocket handler для RDP
│   │   ├── ws_vnc.go            # WebSocket handler для VNC
│   │   └── health.go            # /health endpoint
│   ├── session/
│   │   ├── hub.go               # Hub — менеджер активных WebSocket-сессий
│   │   ├── ssh_session.go       # SSH сессия (PTY + SSH client)
│   │   ├── rdp_session.go       # RDP сессия
│   │   └── vnc_session.go       # VNC сессия
│   ├── proxy/
│   │   ├── bridge.go            # Bidirectional WebSocket ↔ TCP bridge
│   │   └── buffer.go            # Буферизация для flow control
│   ├── metrics/
│   │   └── metrics.go           # Prometheus метрики
│   └── logger/
│       └── logger.go            # Инициализация zap
├── Dockerfile
├── go.mod
└── go.sum
```

## Архитектура

### Общая схема

```
┌──────────┐    WebSocket     ┌──────────────────┐    SSH/TCP     ┌──────────┐
│  Браузер │ ◄──────────────► │  Realtime Service│ ◄────────────► │  Сервер  │
│          │   ws://host:8081 │  (Go)            │   SSH/RDP/VNC  │          │
└──────────┘                  └──────────────────┘                └──────────┘
                                    │
                            ┌───────┴───────┐
                            │    Hub        │
                            │  (sessions)   │
                            └───────────────┘
```

### WebSocket Handler

**Подход:** Отдельный handler для каждого типа подключения. Routing по query parameter.

```go
// URL: ws://realtime:8081/ws?type=ssh|rdp|vnc

func (h *Handler) HandleWebSocket(w http.ResponseWriter, r *http.Request) {
    // 1. Upgrade HTTP → WebSocket
    conn, err := h.upgrader.Upgrade(w, r, nil)
    if err != nil {
        return
    }
    
    // 2. Определить тип
    sessionType := r.URL.Query().Get("type")
    
    // 3. Авторизовать (опционально, future)
    // token := r.Header.Get("Authorization")
    // h.authenticator.Validate(token)
    
    // 4. Создать сессию
    switch sessionType {
    case "ssh":
        h.handleSSH(conn, r)
    case "rdp":
        h.handleRDP(conn, r)
    case "vnc":
        h.handleVNC(conn, r)
    default:
        conn.Close()
    }
}
```

### Session Hub

**Подход:** Concurrency-safe pool активных сессий. Каждая сессия — горутина.

```
Session Hub
├── sessions map[string]*Session
├── CreateSession(params) → sessionID
├── CloseSession(sessionID)
├── SendTo(sessionID, data)
├── ActiveCount() → int
└── Cleanup() → removed count
```

**Жизненный цикл сессии:**

```
1. Клиент подключается по WebSocket
2. Handler создаёт Session в Hub
3. Запускаются 2 горутины:
   ├─ reader: WebSocket → SSH/RDP/VNC
   └─ writer: SSH/RDP/VNC → WebSocket
4. Данные бидирекционально пробрасываются
5. При disconnect:
   ├─ reader завершается (WS closed)
   ├─ writer завершается (ctx canceled)
   └─ Session удаляется из Hub
```

### Proxy Bridge

**Подход:** Bidirectional bridge с буферизацией и flow control.

```go
type Bridge struct {
    wsConn    *websocket.Conn
    tcpConn   net.Conn
    bufferSize int
}

func (b *Bridge) Start(ctx context.Context) error {
    // Клиент → сервер
    go b.wsToTcp(ctx)
    
    // Сервер → клиент
    b.tcpToWs(ctx)
    
    return nil
}

func (b *Bridge) wsToTcp(ctx context.Context) {
    for {
        _, message, err := b.wsConn.ReadMessage()
        if err != nil {
            return // WS closed
        }
        
        // Парсим WebSocket сообщение
        var msg WSMessage
        json.Unmarshal(message, &msg)
        
        if msg.Type == "input" {
            b.tcpConn.Write([]byte(msg.Payload.Data))
        }
    }
}

func (b *Bridge) tcpToWs(ctx context.Context) {
    buf := make([]byte, b.bufferSize) // 4096 по умолчанию
    
    for {
        n, err := b.tcpConn.Read(buf)
        if err != nil {
            return // TCP closed
        }
        
        // Отправляем бинарные данные через BinaryMessage
        b.wsConn.WriteMessage(websocket.BinaryMessage, buf[:n])
    }
}
```

### Flow Control

**Проблема:** Если сервер шлёт данные быстрее, чем клиент их обрабатывает, буфер WebSocket растёт.

**Решение:** Ограничение размера буфера + backpressure.

```go
type BufferedBridge struct {
    wsConn    *websocket.Conn
    tcpConn   net.Conn
    maxBufferSize int // 64KB
    currentBufferSize int
}

func (b *BufferedBridge) tcpToWs() {
    buf := make([]byte, 4096)
    
    for {
        n, err := b.tcpConn.Read(buf)
        if err != nil { return }
        
        // Проверка flow control
        if b.currentBufferSize + n > b.maxBufferSize {
            time.Sleep(10 * time.Millisecond) // backpressure
            continue
        }
        
        b.wsConn.WriteMessage(websocket.BinaryMessage, buf[:n])
        b.currentBufferSize += n
        
        // После отправки — сбросить счётчик (упрощённо)
        b.currentBufferSize = 0
    }
}
```

## Протокол сообщений

### Клиент → Сервис

**Подключение (первое сообщение после handshake):**
```json
{
  "type": "connect",
  "payload": {
    "host": "192.168.1.1",
    "port": 22,
    "user": "admin",
    "password": "secret",
    "type": "ssh"
  }
}
```

**Ввод (во время сессии):**
```json
{ "type": "input", "payload": { "data": "ls -la\n" } }
```

**Resize:**
```json
{ "type": "resize", "payload": { "cols": 120, "rows": 40 } }
```

**Disconnect:**
```json
{ "type": "disconnect", "payload": {} }
```

### Сервис → Клиент

**Успешное подключение:**
```json
{ "type": "connected", "payload": { "sessionId": "sess_abc123" } }
```

**Вывод терминала (BinaryMessage):**
```
[UTF-8 байты терминального вывода]
```

**Управляющие сообщения (TextMessage):**
```json
{ "type": "error", "payload": { "message": "Connection refused" } }
{ "type": "disconnected", "payload": { "reason": "server_closed" } }
{ "type": "resize-ack", "payload": { "cols": 120, "rows": 40 } }
```

## Безопасность

| Мера | Реализация | Комментарий |
|------|------------|-------------|
| TLS (WSS) | Опционально | Для продакшена обязательно |
| Авторизация | Future: JWT | Сейчас — без авторизации (internal network) |
| Rate limiting | Не настроен | Future: ограничить подключения на IP |
| Host key verification | `InsecureIgnoreHostKey()` | Прод: SSH fingerprint store |
| Timeout | `SSH_TIMEOUT` env var | По умолчанию 30 сек |
| Max connections | `MAX_SESSIONS` env var | По умолчанию 100 |

## Мониторинг

### Prometheus метрики

| Метрика | Тип | Описание |
|---------|-----|----------|
| `sessions_active_total` | Gauge | Активные сессии |
| `sessions_created_total` | Counter | Всего созданных сессий |
| `sessions_closed_total` | Counter | Всего закрытых сессий |
| `ws_messages_received_total` | Counter | Сообщений получено |
| `ws_messages_sent_total` | Counter | Сообщений отправлено |
| `ws_bytes_received_total` | Counter | Байт получено |
| `ws_bytes_sent_total` | Counter | Байт отправлено |
| `connection_duration_seconds` | Histogram | Длительность сессий |
| `connect_error_total` | Counter | Ошибки подключения по типу |

### Health Check

```go
// GET /health
func (h *Handler) HealthCheck(w http.ResponseWriter, r *http.Request) {
    w.Header().Set("Content-Type", "application/json")
    w.WriteHeader(http.StatusOK)
    json.NewEncoder(w).Encode(map[string]interface{}{
        "status": "ok",
        "uptime": time.Since(startTime).String(),
        "sessions": hub.ActiveCount(),
        "version": version,
    })
}

// GET /ready
func (h *Handler) ReadyCheck(w http.ResponseWriter, r *http.Request) {
    // Проверка зависимостей (БД, другие сервисы)
    w.WriteHeader(http.StatusOK)
}
```

## Конфигурация

| Переменная | По умолчанию | Описание |
|------------|--------------|----------|
| `SERVER_HOST` | `0.0.0.0` | Адрес bind |
| `SERVER_PORT` | `8081` | Порт WebSocket |
| `MAX_SESSIONS` | `100` | Максимум одновременных сессий |
| `SSH_TIMEOUT` | `30` | Таймаут SSH подключения (сек) |
| `BUFFER_SIZE` | `4096` | Размер буфера proxy bridge |
| `MAX_BUFFER_SIZE` | `65536` | Макс размер буфера (flow control) |
| `LOG_LEVEL` | `info` | Уровень логирования |
| `METRICS_ENABLED` | `true` | Включить Prometheus метрики |

## Обработка ошибок

```go
type SessionError struct {
    SessionID string
    Type      ErrorType // connect, input, output, disconnect
    Message   string
    Recoverable bool
}

// Recoverable — можно ли переподключить
// connect: false (сервер недоступен)
// input: false (сессия мертва)
// output: true (временная сетевая проблема)
// disconnect: false (клиент ушёл)
```

**Стратегия переподключения:**
1. Клиент получает `disconnected` с `recoverable: true`
2. Клиент ждёт 1-5 секунд (экспоненциальный backoff)
3. Клиент переподключается с тем же sessionId
4. Если через 3 попытки не вышло — показывает ошибку

## Зависимости от других сервисов

```
┌──────────┐     WebSocket      ┌──────────────────┐
│  Браузер │ ◄───────────────► │  Realtime Service │
│          │                    │  (порт 8081)      │
└──────────┘                    └────────┬──────────┘
                                         │ SSH/TCP/VNC/RDP
                                          ▼
                                   ┌─────────────┐
                                   │  Удалённые  │
                                   │   Машины    │
                                   └─────────────┘
```

Realtime сервис не зависит от API Layer. Это standalone сервис.

## Развёртывание

### Docker Compose

```yaml
services:
  realtime:
    build: ./apps/realtime
    ports:
      - "8081:8081"
    environment:
      - MAX_SESSIONS=100
      - SSH_TIMEOUT=30
      - LOG_LEVEL=info
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "wget", "-q", "-O-", "http://localhost:8081/health"]
      interval: 10s
      timeout: 5s
      retries: 3
```

### Kubernetes (future)

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: realtime-service
spec:
  replicas: 2
  selector:
    matchLabels:
      app: realtime
  template:
    spec:
      containers:
        - name: realtime
          image: cli-terminal/realtime:latest
          ports:
            - containerPort: 8081
          resources:
            requests:
              memory: "64Mi"
              cpu: "100m"
            limits:
              memory: "256Mi"
              cpu: "500m"
---
apiVersion: v1
kind: Service
metadata:
  name: realtime-service
spec:
  selector:
    app: realtime
  ports:
    - port: 8081
      targetPort: 8081
  type: ClusterIP
```

## Roadmap

| Фаза | Задачи |
|------|--------|
| MVP | WebSocket SSH, basic proxy, Hub |
| v1 | RDP/VNC прокси, flow control, metrics |
| v2 | Авторизация (JWT), rate limiting, TLS |
| v3 | Horizontal scaling, session persistence, sticky sessions |
